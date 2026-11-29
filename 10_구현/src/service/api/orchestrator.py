# 5개 멀티 에이전트 오케스트레이터: 수집 -> 예측 엔진 -> 상인 코치(Ollama) -> 분산 안내(Ollama) -> 측정·리포트(Ollama)
# 모든 LLM 출력은 도구에서 계산된 숫자만 인용하도록 숫자 환각 검사(verify_llm_text) 게이트를 거친다.
from __future__ import annotations

import asyncio
import json
import os
import re
from typing import Any, AsyncGenerator

from .data_loader import load_bundle
from .engine import signed_pct
from .ollama_client import discover_ollama, ollama_chat
from .seoul_openapi import fetch_seoul_live
from .tools import (
    tool_check_station_congestion,
    tool_collect_city_status,
    tool_forecast_alley_flow,
    tool_measure_event_spill,
    verify_citations,
    verify_llm_text,
)

# 도메인 고정 기준치(250m 격자, 30분 구간, 10분 단위, 15% 기준 등)는 서술 허용
_BENIGN_CORES = {"10", "15", "30", "250"}


# 현재 에이전트 실행 백엔드(Ollama / 외부 API / 규칙) 상세 정보 반환
def current_agent_info(force_refresh: bool = False) -> dict[str, Any]:
    ol = discover_ollama(force=force_refresh)
    if ol["available"]:
        return {
            "mode": "live",
            "provider": "ollama",
            "model": ol["model"],
            "availableModels": ol["models"],
            "ollamaUrl": ol["baseUrl"],
        }
    if os.getenv("OPENAI_API_KEY"):
        return {"mode": "live", "provider": "openai", "model": os.getenv("OPENAI_MODEL", "gpt-4o-mini"), "availableModels": [], "ollamaUrl": None}
    if os.getenv("GEMINI_API_KEY"):
        return {"mode": "live", "provider": "gemini", "model": os.getenv("GEMINI_MODEL", "gemini-2.0-flash"), "availableModels": [], "ollamaUrl": None}
    return {"mode": "rules", "provider": "rules", "model": None, "availableModels": [], "ollamaUrl": None}


# 하위 호환용 모드 문자열 반환
def current_agent_mode() -> str:
    return current_agent_info()["mode"]


# 숫자 표기 헬퍼
def _num(n: int) -> str:
    return f"{n:,}"


# 5단계 멀티 에이전트 파이프라인을 비동기 SSE 이벤트 스트림으로 실행한다.
async def run_pipeline_events(
    event_id: str | None = None,
    alley_id: str = "al-gwanghui",
    usual_close: str = "22:00",
    step_delay: float = 0.16,
    model: str | None = None,
) -> AsyncGenerator[dict[str, Any], None]:
    info = current_agent_info()
    mode = info["mode"]
    use_ollama = info["provider"] == "ollama"
    active_model = model if (model and model in info["availableModels"]) else info["model"]

    yield {
        "type": "pipeline_start",
        "mode": mode,
        "provider": info["provider"],
        "model": active_model,
        "alleyId": alley_id,
        "eventId": event_id,
        "usualClose": usual_close,
    }

    # 1. 수집 에이전트
    yield {"type": "agent_start", "agentId": "collector", "name": "수집 에이전트", "role": "실시간 도시데이터·행사 일정 감시"}
    yield {"type": "tool_call", "agentId": "collector", "tool": "collect_city_status", "args": {"eventId": event_id}}
    if step_delay:
        await asyncio.sleep(step_delay)
    c_out = tool_collect_city_status(event_id)
    cr = c_out["result"]
    yield {"type": "tool_result", "agentId": "collector", "tool": c_out["tool"], "elapsedMs": c_out["elapsedMs"], "output": cr}
    yield {
        "type": "agent_done",
        "agentId": "collector",
        "summary": f"{cr['siteName']} {cr['placesMonitored']}곳 상시 감시 중 ({_num(cr['recordsCollected'])}건 · {cr['intervalMin']}분 간격), 대상 행사 '{cr['eventName']}' 종료 {cr['eventEnd']} 확인",
    }

    # 2. 예측 엔진
    yield {"type": "agent_start", "agentId": "forecaster", "name": "예측 엔진", "role": "250m 격자 30분 단위 골목 유입 계산"}
    yield {"type": "tool_call", "agentId": "forecaster", "tool": "forecast_alley_flow", "args": {"alleyId": alley_id, "usualClose": usual_close}}
    if step_delay:
        await asyncio.sleep(step_delay)
    f_out = tool_forecast_alley_flow(alley_id, usual_close)
    fr = f_out["result"]
    yield {"type": "tool_result", "agentId": "forecaster", "tool": f_out["tool"], "elapsedMs": f_out["elapsedMs"], "output": fr}
    vs_txt = signed_pct(fr["vsBaselinePct"]) if fr.get("vsBaselinePct") is not None else "—"
    yield {
        "type": "agent_done",
        "agentId": "forecaster",
        "summary": f"{fr['alleyName']}({fr['cellId']}) 최대 {fr['peakTime']} · {_num(fr['peakP50'])}명 (범위 {_num(fr['peakP10'])}~{_num(fr['peakP90'])}명, 평소 대비 {vs_txt})",
    }

    # 3. 상인 코치 에이전트 (Ollama LLM 작성 + 숫자 환각 검사 게이트)
    yield {"type": "agent_start", "agentId": "coach", "name": "상인 코치 에이전트", "role": "마감 시각 맞춤 행동 제안 및 숫자 검사"}
    allowed_specs = {
        "usualClose": (usual_close, "선택한 평소 마감 시각"),
        "extendUntil": (str(fr.get("extendUntil") or usual_close), "연장 권장 시각"),
        "extendMin": (f"{fr.get('extendMin', 0)}분", "연장 추천 시간"),
        "extraPassers": (f"{_num(fr.get('extraPassers', 0))}명", "연장 구간 예상 통행"),
        "extraCustomers": (f"{_num(fr.get('extraCustomers', 0))}명", "연장 구간 추가 예상 손님"),
        "conversion": (f"{fr.get('conversionPct', 5)}%", "가정 유입 비율"),
        "peakTime": (str(fr.get("peakTime", "")), "최대 30분 시작"),
        "peakP50": (f"{_num(fr.get('peakP50', 0))}명", "최대 30분 통행"),
        "vsBaselinePct": (vs_txt, "평소 대비 증감"),
    }
    allowed_vals = {k: v[0] for k, v in allowed_specs.items()}

    if fr.get("extendUntil"):
        fallback_citations = [
            {"key": "usualClose", "shown": usual_close},
            {"key": "extendUntil", "shown": fr["extendUntil"]},
            {"key": "extendMin", "shown": f"{fr['extendMin']}분"},
            {"key": "extraPassers", "shown": f"{_num(fr['extraPassers'])}명"},
            {"key": "extraCustomers", "shown": f"{_num(fr['extraCustomers'])}명"},
        ]
        fallback_text = (
            f"평소 마감({usual_close})보다 {fr['extendUntil']}까지 {fr['extendMin']}분 더 열면 "
            f"통행 {_num(fr['extraPassers'])}명 중 손님 약 {_num(fr['extraCustomers'])}명을 더 만날 수 있어요."
        )
    else:
        fallback_citations = [{"key": "usualClose", "shown": usual_close}]
        fallback_text = f"{usual_close} 이후에는 평소 대비 15% 이상 크게 늘지 않아 평소대로 마감하셔도 돼요."

    advice_text = fallback_text
    citations = fallback_citations
    guard = verify_citations(citations, allowed_vals)
    coach_llm_meta: dict[str, Any] = {}

    if use_ollama:
        yield {
            "type": "tool_call",
            "agentId": "coach",
            "tool": f"ollama.chat({active_model})",
            "args": {"alley": fr["alleyName"], "close": usual_close},
        }
        sys_p = (
            "당신은 서울 동대문(DDP) 인근 소상공인 사장님을 돕는 '골목 밤예보 상인 코치 AI'입니다.\n"
            "반드시 [근거 수치]에 적힌 숫자와 의미를 정확히 일치시켜 사용하고, 목록에 없는 숫자는 절대 새로 만들지 마세요.\n"
            "특히 '추가 예상 손님'은 직원 수가 아니라 매장에 더 들어올 손님 수입니다.\n"
            "불릿·마크다운 없이 자연스러운 한국어 존댓말 2문장으로 연장 영업 제안과 피크 대비 조언만 작성하세요."
        )
        usr_p = (
            f"대상 골목: {fr['alleyName']}\n"
            f"[근거 수치]\n"
            f"- 평소 마감: {usual_close}\n"
            f"- 권장 연장 마감: {fr.get('extendUntil') or '연장 불필요'}\n"
            f"- 연장 시간: {fr.get('extendMin', 0)}분\n"
            f"- 연장 구간 예상 통행: {_num(fr.get('extraPassers', 0))}명\n"
            f"- 추가 예상 손님: {_num(fr.get('extraCustomers', 0))}명 (유입률 {fr.get('conversionPct', 5)}%)\n"
            f"- 최대 혼잡 시각: {fr.get('peakTime')} ({_num(fr.get('peakP50', 0))}명, 평소 대비 {vs_txt})\n"
            "위 수치만 인용해 오늘 밤 사장님께 드릴 핵심 행동 제안 2문장을 써 주세요."
        )
        llm = await asyncio.to_thread(ollama_chat, sys_p, usr_p, active_model, 0.2, 160, 30.0)
        if llm:
            v = verify_llm_text(llm["text"], allowed_specs, _BENIGN_CORES)
            coach_llm_meta = {"llmModel": llm["model"], "elapsedMs": llm["elapsedMs"]}
            if v["guard"]["ok"] and v["guard"]["passed"] >= 1:
                advice_text = llm["text"]
                citations = v["citations"]
                guard = v["guard"]
            else:
                # 환각 숫자가 감지되면 1회 엄격 보정 후에도 실패 시 검증된 안전 문구로 자동 교체
                fix_p = (
                    f"이전 답변에 근거 없는 숫자({', '.join(v['guard']['problems'])})가 포함되었습니다.\n"
                    f"반드시 아래 숫자만 사용해 2문장으로 다시 작성하세요: "
                    f"{usual_close}, {fr.get('extendUntil') or usual_close}, {fr.get('extendMin', 0)}분, "
                    f"{_num(fr.get('extraPassers', 0))}명, {_num(fr.get('extraCustomers', 0))}명."
                )
                llm2 = await asyncio.to_thread(ollama_chat, sys_p, fix_p, active_model, 0.1, 140, 25.0)
                if llm2:
                    v2 = verify_llm_text(llm2["text"], allowed_specs, _BENIGN_CORES)
                    coach_llm_meta["elapsedMs"] = round(coach_llm_meta["elapsedMs"] + llm2["elapsedMs"], 1)
                    if v2["guard"]["ok"] and v2["guard"]["passed"] >= 1:
                        advice_text = llm2["text"]
                        citations = v2["citations"]
                        guard = v2["guard"]
    elif step_delay:
        await asyncio.sleep(step_delay)

    yield {"type": "guard_check", "agentId": "coach", "guard": guard}
    yield {
        "type": "agent_done",
        "agentId": "coach",
        "summary": advice_text,
        "citations": citations,
        "guard": guard,
        **coach_llm_meta,
    }

    # 4. 분산 안내 에이전트 (도구 계산 + Ollama 우회 안내 초안)
    yield {"type": "agent_start", "agentId": "detour", "name": "분산 안내 에이전트", "role": "역 혼잡 임계 감시 및 골목 우회 안내"}
    yield {"type": "tool_call", "agentId": "detour", "tool": "check_station_congestion", "args": {}}
    if step_delay:
        await asyncio.sleep(step_delay)
    d_out = tool_check_station_congestion()
    dr = d_out["result"]
    yield {"type": "tool_result", "agentId": "detour", "tool": d_out["tool"], "elapsedMs": d_out["elapsedMs"], "output": dr}
    det_elapsed = d_out["elapsedMs"]
    if dr.get("congested") and dr.get("altStation"):
        det_summary = (
            f"{dr['windowFrom']}~{dr['windowTo']} {dr['station']['name']} 혼잡 초과(최대 {_num(dr['peakExits'])}명/10분) -> "
            f"{dr['detourAlley']['name']} 경유 {dr['altStation']['name']} 우회 안내 초안 생성"
        )
        if use_ollama:
            det_specs = {
                "from": (str(dr["windowFrom"]), "혼잡 시작 시각"),
                "to": (str(dr["windowTo"]), "혼잡 종료 시각"),
                "peakExits": (f"{_num(dr['peakExits'])}명", "최대 10분 하차 인원"),
                "threshold": (f"{_num(dr['threshold'])}명", "혼잡 기준"),
            }
            sys_d = (
                "당신은 서울시 야간 인파 분산 안내 AI입니다. "
                "제공된 숫자만 그대로 사용하고 없는 숫자를 절대 만들지 마세요. 1~2문장 한국어로 간결한 현장 우회 안내 문구를 작성하세요."
            )
            usr_d = (
                f"혼잡 역: {dr['station']['name']} ({dr['windowFrom']}~{dr['windowTo']}, 최대 {_num(dr['peakExits'])}명/10분, 기준 {_num(dr['threshold'])}명)\n"
                f"우회 경로: {dr['detourAlley']['name']} 경유 -> {dr['altStation']['name']}\n"
                "위 숫자만 사용해 자치구 현장 안내판·앱 푸시용 우회 안내 요약을 1~2문장으로 작성하세요."
            )
            llm_d = await asyncio.to_thread(ollama_chat, sys_d, usr_d, active_model, 0.2, 130, 25.0)
            if llm_d:
                vd = verify_llm_text(llm_d["text"], det_specs, _BENIGN_CORES)
                det_elapsed = round(det_elapsed + llm_d["elapsedMs"], 1)
                if vd["guard"]["ok"] and vd["guard"]["passed"] >= 1:
                    det_summary = llm_d["text"]
    else:
        det_summary = "혼잡 기준을 초과하는 역 시간대가 없어 분산 안내를 보류했습니다."
    yield {"type": "agent_done", "agentId": "detour", "summary": det_summary, "elapsedMs": det_elapsed}

    # 5. 측정·리포트 에이전트 (도구 실측 + Ollama 구청 리포트 요약)
    yield {"type": "agent_start", "agentId": "reporter", "name": "측정·리포트 에이전트", "role": "행사 확산 실측 및 구청 리포트·보정"}
    yield {"type": "tool_call", "agentId": "reporter", "tool": "measure_event_spill", "args": {"eventId": event_id}}
    if step_delay:
        await asyncio.sleep(step_delay)
    m_out = tool_measure_event_spill(event_id)
    mr = m_out["result"]
    yield {"type": "tool_result", "agentId": "reporter", "tool": m_out["tool"], "elapsedMs": m_out["elapsedMs"], "output": mr}
    rad_txt = f"{_num(mr['spreadRadiusM'])}m" if mr.get("spreadRadiusM") is not None else "측정 부족"
    dwell_txt = f"{mr['dwellMin']}분" if mr.get("dwellMin") is not None else "측정 부족"
    rep_summary = (
        f"'{mr['eventName']}' 실측 완료: 확산 반경 {rad_txt} ({mr['peakAtTime']} 기준), "
        f"종료 후 머문 시간 {dwell_txt}. 구청 A4 리포트 생성 및 예측 엔진 보정 준비."
    )
    rep_elapsed = m_out["elapsedMs"]
    if use_ollama and mr.get("spreadRadiusM") is not None:
        rep_specs = {
            "radius": (rad_txt, "확산 반경"),
            "peakAt": (str(mr.get("peakAtTime") or ""), "최대 확산 시각"),
            "dwell": (dwell_txt, "종료 후 머문 시간"),
        }
        sys_r = (
            "당신은 서울시 자치구 야간경제 성과 분석 AI입니다. "
            "제공된 숫자만 그대로 사용하고 없는 숫자를 절대 만들지 마세요. 1~2문장으로 구청 보고서 핵심 시사점을 작성하세요."
        )
        usr_r = (
            f"행사명: {mr['eventName']}\n"
            f"확산 반경: {rad_txt} ({mr.get('peakAtTime')} 기준)\n"
            f"종료 후 골목 체류 시간: {dwell_txt}\n"
            "위 수치만 인용해 구청 담당자용 핵심 요약 1~2문장을 써 주세요."
        )
        llm_r = await asyncio.to_thread(ollama_chat, sys_r, usr_r, active_model, 0.2, 130, 25.0)
        if llm_r:
            vr = verify_llm_text(llm_r["text"], rep_specs, _BENIGN_CORES)
            rep_elapsed = round(rep_elapsed + llm_r["elapsedMs"], 1)
            if vr["guard"]["ok"] and vr["guard"]["passed"] >= 1:
                rep_summary = llm_r["text"]

    yield {"type": "agent_done", "agentId": "reporter", "summary": rep_summary, "elapsedMs": rep_elapsed}

    yield {
        "type": "pipeline_complete",
        "mode": mode,
        "provider": info["provider"],
        "model": active_model,
        "briefing": {
            "alleyName": fr["alleyName"],
            "merchantAction": advice_text,
            "detourAction": det_summary,
            "reportEventId": mr["eventId"],
            "guard": guard,
        },
    }


# 상인 자연어 질문 -> 도구 계산 + Ollama LLM 자연어 응답 + 숫자 환각 자동 검사(실패 시 1회 보정 후 규칙 폴백)
def answer_merchant_question(
    question: str,
    alley_id: str,
    usual_close: str | None = None,
    model: str | None = None,
) -> dict[str, Any]:
    b = load_bundle()
    q = question.strip()
    f_out = tool_forecast_alley_flow(alley_id, usual_close)
    fr = f_out["result"]
    m_out = tool_measure_event_spill()
    mr = m_out["result"]
    d_out = tool_check_station_congestion()
    dr = d_out["result"]
    alley_m = next((a for a in mr["alleys"] if a["id"] == alley_id), None)
    up_ev = b["events"]["upcoming"]
    up_end = up_ev["end"]
    usual_day = f"평소 {up_ev['weekday']}요일"

    # 의도 분류 (분석 로그 및 규칙 폴백 공용)
    if re.search(r"비 ?(오|와|내)|날씨|눈 ?(오|와)|추우|추워|우산", q):
        intent = "weather"
    elif re.search(r"지난 ?행사|저번 ?행사|지난번|예전|전에", q):
        intent = "past"
    elif re.search(r"몇 ?시까지|연장|마감|닫|문 ?열", q):
        intent = "close"
    elif re.search(r"언제|제일|가장|붐|몰려|피크", q):
        intent = "peak"
    elif re.search(r"평소|많아|적어|비교|얼마나", q):
        intent = "compare"
    else:
        intent = "freeform"

    vs_str = signed_pct(fr["vsBaselinePct"]) if fr.get("vsBaselinePct") is not None else "0%"
    past_peak_str = signed_pct(alley_m["peakPct"]) if alley_m and alley_m["peakPct"] is not None else "0%"
    past_time_str = str(alley_m["peakTime"]) if alley_m and alley_m["peakTime"] else "—"

    allowed_specs: dict[str, tuple[str, str]] = {
        "usualClose": (fr["usualClose"], "선택한 평소 마감 시각"),
        "extendUntil": (str(fr.get("extendUntil") or fr["usualClose"]), f"예측 엔진 · {fr['alleyName']} 연장 권장 시각"),
        "extendMin": (f"{fr.get('extendMin', 0)}분", "예측 엔진 · 연장 권장 시간"),
        "extraPassers": (f"{_num(fr.get('extraPassers', 0))}명", "예측 엔진 · 연장 구간 통행 p50 합"),
        "extraCustomers": (f"{_num(fr.get('extraCustomers', 0))}명", "예측 엔진 · 추가 예상 손님"),
        "conversion": (f"{fr.get('conversionPct', 5)}%", "가정 · 통행 중 매장 유입 비율"),
        "peakTime": (fr["peakTime"], "예측 엔진 · 가장 많은 30분 시작"),
        "peakEnd": (fr["peakEnd"], "예측 엔진 · 가장 많은 30분 끝"),
        "peakP50": (f"{_num(fr['peakP50'])}명", "예측 엔진 · 최대 30분 통행 p50"),
        "peakP10": (f"{_num(fr.get('peakP10', 0))}명", "예측 엔진 · 보수적 하한 p10"),
        "peakP90": (f"{_num(fr.get('peakP90', 0))}명", "예측 엔진 · 최대 상한 p90"),
        "totalP50": (f"{_num(fr['totalP50'])}명", f"예측 엔진 · {fr['alleyName']} 예보 구간 p50 합"),
        "totalBaseline": (f"{_num(fr['totalBaseline'])}명", f"{usual_day} 통행 합"),
        "vsBaselinePct": (vs_str, f"{usual_day} 대비 증감"),
        "eventEnd": (up_end, "행사 일정 · 종료 시각"),
        "distanceM": (f"{_num(fr['distanceM'])}m", "DDP로부터의 직선 거리"),
        "pastPeak": (past_peak_str, "생활인구 다시 보기 · 지난 행사 최대 증감"),
        "pastTime": (past_time_str, "생활인구 다시 보기 · 지난 행사 최대 시각"),
    }
    if dr.get("congested"):
        allowed_specs["detourFrom"] = (str(dr["windowFrom"]), "역 혼잡 시작 시각")
        allowed_specs["detourTo"] = (str(dr["windowTo"]), "역 혼잡 종료 시각")
        allowed_specs["detourPeak"] = (f"{_num(dr['peakExits'])}명", "역 10분 최대 하차 인원")

    # 서울시 실시간 Open API 연결 시 실제 기온·혼잡도·추정 인구도 근거 수치에 추가
    seoul_snap = fetch_seoul_live()
    seoul_ctx_line = ""
    if seoul_snap.get("connected") and seoul_snap.get("citydata"):
        cd = seoul_snap["citydata"]
        if cd.get("ppltnMin") is not None:
            allowed_specs["liveMin"] = (f"{_num(cd['ppltnMin'])}명", "서울시 실시간 도시데이터 · 최소 추정 인구")
        if cd.get("ppltnMax") is not None:
            allowed_specs["liveMax"] = (f"{_num(cd['ppltnMax'])}명", "서울시 실시간 도시데이터 · 최대 추정 인구")
        if cd.get("temp") is not None:
            allowed_specs["liveTemp"] = (f"{cd['temp']}°C", "서울시 실시간 도시데이터 · 현재 기온")
        ddp_ev_names = ", ".join(e["title"] for e in (cd.get("ddpEvents") or [])[:2])
        seoul_ctx_line = (
            f"\n[서울시 실시간 도시데이터 실측 ({cd.get('ppltnTime')})]\n"
            f"- {cd['areaName']} 현재 혼잡도: {cd['congestLevel']}, 추정 인구 {_num(cd.get('ppltnMin') or 0)}~{_num(cd.get('ppltnMax') or 0)}명\n"
            f"- 현재 기온: {cd.get('temp')}°C (강수: {cd.get('precipitation') or '없음'}, 미세먼지: {cd.get('pm25Index') or '정보 없음'})\n"
            + (f"- DDP 실시간 진행 행사: {ddp_ev_names}\n" if ddp_ev_names else "")
        )

    allowed = {k: v[0] for k, v in allowed_specs.items()}

    # 1) Ollama 라이브 모드 우선 시도 (자유 질문·재고·우회·연장 모두 대응 + 숫자 환각 게이트)
    info = current_agent_info()
    if info["provider"] == "ollama":
        active_model = model if (model and model in info["availableModels"]) else info["model"]
        sys_prompt = (
            "당신은 서울 동대문(DDP) 인근 골목 사장님을 돕는 친절하고 실용적인 '골목 밤예보 AI 상인 코치'입니다.\n"
            "규칙:\n"
            "1. 답변에 쓰는 모든 숫자·시각·인원·비율은 반드시 아래 [예측 엔진 근거 수치]에 있는 값만 그대로 쓰세요.\n"
            "2. 목록에 없는 숫자(임의 매출액, 임의 할인액, 임의 퍼센트 등)는 절대 지어내지 마세요.\n"
            "3. 날씨·비 예보는 아직 모델에 미포함이라고 솔직히 안내하세요.\n"
            "4. 불릿이나 마크다운 기호(** 등) 없이 자연스러운 한국어 존댓말 2~4문장으로 답하세요."
        )
        detour_line = (
            f"- 역 혼잡 우회: {dr['station']['name']} {dr['windowFrom']}~{dr['windowTo']} 최대 {_num(dr['peakExits'])}명/10분 -> "
            f"{dr['detourAlley']['name']} 경유 {dr['altStation']['name']} 우회 유도"
            if dr.get("congested") and dr.get("altStation")
            else "- 역 혼잡 우회: 기준 초과 구간 없음"
        )
        user_prompt = (
            f"[매장 위치] {fr['alleyName']} (DDP에서 {allowed['distanceM']})\n"
            f"[오늘 행사] {up_ev['name']} (종료 시각 {up_end})\n"
            f"[예측 엔진 근거 수치]\n"
            f"- 평소 마감 시각: {allowed['usualClose']}\n"
            f"- 연장 영업 추천: {allowed['extendUntil']}까지 ({allowed['extendMin']} 연장)\n"
            f"- 연장 구간 예상 통행: {allowed['extraPassers']} / 추가 예상 손님: {allowed['extraCustomers']} (매장 유입률 가정 {allowed['conversion']})\n"
            f"- 가장 붐비는 30분: {allowed['peakTime']}~{allowed['peakEnd']} (약 {allowed['peakP50']}, 범위 {allowed['peakP10']}~{allowed['peakP90']})\n"
            f"- 저녁~자정 누적 통행: {allowed['totalP50']} ({usual_day} {allowed['totalBaseline']} 대비 {allowed['vsBaselinePct']})\n"
            f"- 지난 행사({mr['eventName']}) 실측 최대: {allowed['pastTime']} 기준 평소 대비 {allowed['pastPeak']}\n"
            f"{detour_line}"
            f"{seoul_ctx_line}\n\n"
            f"[사장님 질문] {q}"
        )
        llm = ollama_chat(sys_prompt, user_prompt, model=active_model, temperature=0.2, num_predict=240, timeout=35.0)
        if llm:
            v = verify_llm_text(llm["text"], allowed_specs, _BENIGN_CORES)
            total_ms = round(f_out["elapsedMs"] + llm["elapsedMs"], 1)
            if not v["guard"]["ok"]:
                # 환각 숫자 발견 시 1회 자동 교정 요청
                fix_prompt = (
                    f"이전 답변에 예측 엔진에 없는 숫자가 포함되었습니다: {', '.join(v['guard']['problems'])}.\n"
                    f"질문 '{q}'에 대해 아래 [예측 엔진 근거 수치]의 숫자만 그대로 쓰거나 숫자를 생략해 2~3문장으로 다시 답하세요.\n"
                    f"허용 숫자: {', '.join(allowed.values())}"
                )
                llm2 = ollama_chat(sys_prompt, fix_prompt, model=active_model, temperature=0.1, num_predict=200, timeout=30.0)
                if llm2:
                    v = verify_llm_text(llm2["text"], allowed_specs, _BENIGN_CORES)
                    total_ms = round(total_ms + llm2["elapsedMs"], 1)
            if v["guard"]["ok"]:
                return {
                    "mode": "live",
                    "provider": "ollama",
                    "model": llm["model"],
                    "intent": intent,
                    "toolUsed": f"{f_out['tool']} + ollama({llm['model']})",
                    "elapsedMs": total_ms,
                    "parts": v["parts"],
                    "guard": v["guard"],
                }

    # 2) Ollama 미연결 또는 보정 실패 시: 100% 결정론적 규칙 엔진 안전 폴백
    parts: list[dict[str, str]] = []
    citations: list[dict[str, str]] = []

    def add_text(v: str) -> None:
        parts.append({"t": "text", "v": v})

    def add_ref(key: str, label: str) -> None:
        val = allowed[key]
        parts.append({"t": "ref", "key": key, "shown": val, "label": label})
        citations.append({"key": key, "shown": val})

    if intent == "close":
        if fr.get("extendUntil"):
            add_text("평소처럼 ")
            add_ref("usualClose", "선택한 평소 마감 시각")
            add_text("에 닫으면 행사 손님을 놓쳐요. ")
            add_ref("extendUntil", f"예측 엔진 · {fr['alleyName']} 연장 권장 시각")
            add_text("까지 열면 그동안 ")
            add_ref("extraPassers", "예측 엔진 · 연장 구간 통행 p50 합")
            add_text("이 지나갈 것으로 보여요. 그중 ")
            add_ref("conversion", "가정 · 통행 중 매장 유입 비율")
            add_text("가 들어온다고 치면 손님 ")
            add_ref("extraCustomers", "예측 엔진 · 추가 예상 손님")
            add_text(" 정도예요.")
        else:
            add_text("오늘은 ")
            add_ref("usualClose", "선택한 평소 마감 시각")
            add_text(" 이후에 평소보다 크게 늘지 않아요. 평소대로 닫으셔도 돼요.")
    elif intent == "compare":
        add_text(f"오늘 저녁부터 자정까지 {fr['alleyName']} 앞을 지나는 사람은 ")
        add_ref("totalP50", f"예측 엔진 · {fr['alleyName']} 예보 구간 p50 합")
        add_text(f"으로 예상돼요. {usual_day} ")
        add_ref("totalBaseline", f"{usual_day} 통행 합")
        add_text("보다 ")
        add_ref("vsBaselinePct", f"{usual_day} 대비 증감")
        add_text("예요.")
    elif intent == "peak":
        add_ref("peakTime", "예측 엔진 · 가장 많은 30분 시작")
        add_text("부터 ")
        add_ref("peakEnd", "예측 엔진 · 가장 많은 30분 끝")
        add_text("까지가 가장 많아요. 이 사이에 ")
        add_ref("peakP50", "예측 엔진 · 최대 30분 통행 p50")
        add_text(" 안팎이 지나갈 것으로 보여요. 행사는 ")
        add_ref("eventEnd", "행사 일정 · 종료 시각")
        add_text("에 끝나요.")
    elif intent == "past" and alley_m and alley_m["peakPct"] is not None:
        add_text(f"지난 행사({mr['eventName']}) 때 {fr['alleyName']}은 평소보다 최대 ")
        add_ref("pastPeak", "생활인구 다시 보기 · 평소 대비 최대")
        add_text("까지 늘었어요. 가장 많았던 때는 ")
        add_ref("pastTime", "생활인구 다시 보기 · 최대 시각")
        add_text("이에요.")
    elif intent == "weather":
        add_text("날씨는 아직 예측에 넣지 않았어요. 비가 오면 숫자가 달라질 수 있으니, 오늘 예보는 맑은 날 기준으로 봐 주세요.")
    else:
        add_text('그 질문은 아직 답하지 못해요. "몇 시까지 열까요?"나 "언제 제일 붐벼요?"처럼 물어봐 주세요.')

    guard = verify_citations(citations, allowed)
    return {
        "mode": "rules",
        "provider": "rules",
        "model": None,
        "intent": intent,
        "toolUsed": f_out["tool"],
        "elapsedMs": f_out["elapsedMs"],
        "parts": parts,
        "guard": guard,
    }


# SSE 직렬화 포맷
def sse_format(event: dict[str, Any]) -> str:
    return f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
