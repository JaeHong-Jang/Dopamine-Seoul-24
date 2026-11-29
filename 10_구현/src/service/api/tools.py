# 에이전트 도구 모음과 숫자 환각 검사기: 모든 에이전트는 아래 도구의 출력만 인용할 수 있다.
from __future__ import annotations

import re
import time
from typing import Any

from .data_loader import load_bundle
from .engine import alley_outlook, alley_peak, dwell_minutes, signed_pct, spread_radius, station_detour, to_min


# 도구 1: 실시간 도시데이터 수집 상태 및 행사 일정 점검
def tool_collect_city_status(event_id: str | None = None) -> dict[str, Any]:
    t0 = time.perf_counter()
    b = load_bundle()
    col = b["collection"]
    ev_file = b["events"]
    past = ev_file["past"]
    ev = next((e for e in past if e["id"] == event_id), None) or (ev_file["upcoming"] if event_id == ev_file["upcoming"]["id"] else past[0])
    return {
        "tool": "collect_city_status",
        "elapsedMs": round((time.perf_counter() - t0) * 1000, 1),
        "result": {
            "siteName": b["site"]["site"]["name"],
            "eventId": ev["id"],
            "eventName": ev["name"],
            "eventEnd": ev["end"],
            "placesMonitored": col["places"],
            "recordsCollected": col["records"],
            "intervalMin": col["intervalMin"],
            "dataKind": b["site"]["meta"]["kind"],
        },
    }


# 도구 2: 골목별 오늘 밤 유입 예측 (예측 엔진 호출)
def tool_forecast_alley_flow(alley_id: str, usual_close: str | None = None) -> dict[str, Any]:
    t0 = time.perf_counter()
    b = load_bundle()
    alley = next((a for a in b["site"]["site"]["alleys"] if a["id"] == alley_id), b["site"]["site"]["alleys"][0])
    out = alley_outlook(b["forecast"], alley["id"], usual_close)
    return {
        "tool": "forecast_alley_flow",
        "elapsedMs": round((time.perf_counter() - t0) * 1000, 1),
        "result": {
            "alleyName": alley["name"],
            "distanceM": alley["distanceM"],
            "cellId": alley["cellId"],
            **(out or {}),
        },
    }


# 도구 3: 역 혼잡 임계 초과 및 골목 우회 동선 탐색
def tool_check_station_congestion() -> dict[str, Any]:
    t0 = time.perf_counter()
    b = load_bundle()
    det = station_detour(b)
    return {
        "tool": "check_station_congestion",
        "elapsedMs": round((time.perf_counter() - t0) * 1000, 1),
        "result": det,
    }


# 도구 4: 지난 행사 실측 확산 지표(반경·머문 시간·골목별 최대) 계산
def tool_measure_event_spill(event_id: str | None = None) -> dict[str, Any]:
    t0 = time.perf_counter()
    b = load_bundle()
    past = b["events"]["past"]
    ev = next((e for e in past if e["id"] == event_id), past[0])
    replay = b["replays"]["replays"].get(ev["id"])
    if not replay:
        ev = past[0]
        replay = b["replays"]["replays"][ev["id"]]
    cells = b["site"]["cells"]
    bands = b["site"]["bands"]
    rad = spread_radius(replay, cells, bands, ev)
    dwell = dwell_minutes(replay, cells, bands, ev)
    alleys = []
    for a in b["site"]["site"]["alleys"]:
        pk = alley_peak(replay, a["cellId"], ev)
        alleys.append({
            "id": a["id"],
            "name": a["name"],
            "distanceM": a["distanceM"],
            "peakPct": pk["value"] if pk else None,
            "peakTime": pk["time"] if pk else None,
        })
    return {
        "tool": "measure_event_spill",
        "elapsedMs": round((time.perf_counter() - t0) * 1000, 1),
        "result": {
            "eventId": ev["id"],
            "eventName": ev["name"],
            "spreadRadiusM": rad["radius"],
            "peakAtTime": rad["atTime"],
            "dwellMin": dwell["min"] if dwell else None,
            "dwellCensored": dwell["censored"] if dwell else False,
            "alleys": alleys,
        },
    }


# 숫자 환각 검사기: 문장에 등장한 숫자 인용이 엔진 도구 출력과 100% 일치하는지 검증한다.
def verify_citations(citations: list[dict[str, Any]], allowed_values: dict[str, str]) -> dict[str, Any]:
    passed = 0
    problems: list[str] = []
    for c in citations:
        key = c.get("key", "")
        shown = str(c.get("shown", ""))
        expected = allowed_values.get(key)
        if expected is None:
            problems.append(f"알 수 없는 근거 키: {key}")
        elif expected != shown:
            problems.append(f"값 불일치 ({key}): 표기={shown}, 엔진={expected}")
        else:
            passed += 1
    return {"passed": passed, "total": len(citations), "ok": len(problems) == 0, "problems": problems}


# 자유 텍스트에 근거 없는 생숫자가 섞였는지 점검한다.
def check_raw_digits(text: str) -> list[str]:
    return re.findall(r"\d+", text)


# LLM 생성 문장에서 숫자를 추출해 도구 출력과 대조하고, 검증된 숫자를 클릭 가능한 근거 칩(parts)으로 변환한다.
_NUM_TOKEN_RE = re.compile(
    r"(?<!\d)(\d{1,2}:\d{2}|[+-]?\d[\d,]*(?:\.\d+)?(?:\s*(?:%|명|분|원|m|km|시간|시|곳|건|호선))?)"
)


def _norm_num_core(raw: str) -> str:
    s = raw.strip().replace(",", "").replace(" ", "")
    if ":" in s:
        return s
    m = re.match(r"^[+-]?(\d+(?:\.\d+)?)", s)
    return m.group(1) if m else s


def verify_llm_text(
    text: str,
    allowed_specs: dict[str, tuple[str, str]],
    extra_allowed_cores: set[str] | None = None,
) -> dict[str, Any]:
    # allowed_specs: key -> (formatted_value, human_label)
    exact_map: dict[str, tuple[str, str]] = {}
    core_map: dict[str, tuple[str, str]] = {}
    for key, (val, label) in allowed_specs.items():
        clean_val = str(val).strip()
        if not clean_val or clean_val == "—":
            continue
        exact_map[clean_val.replace(" ", "")] = (key, label)
        core = _norm_num_core(clean_val)
        if core and core not in core_map:
            core_map[core] = (key, label)

    benign = set(extra_allowed_cores or set())
    parts: list[dict[str, str]] = []
    citations: list[dict[str, str]] = []
    problems: list[str] = []
    passed = 0
    total = 0
    pos = 0

    for m in _NUM_TOKEN_RE.finditer(text):
        start, end = m.span(1)
        tok = m.group(1)
        after = text[end : end + 2]
        before = text[max(0, start - 2) : start]

        # 번호 매기기(예: "1. ", "2) ")나 마크다운 헤더 번호는 서수이므로 패스
        if re.fullmatch(r"\d", tok) and (after.startswith(". ") or after.startswith(") ")) and (start == 0 or before.endswith("\n")):
            continue
        # 지하철 호선 표기(2호선 등)는 고정 지명
        if tok.endswith("호선"):
            continue

        compact = tok.replace(" ", "")
        core = _norm_num_core(tok)
        matched = exact_map.get(compact) or core_map.get(core)

        if matched:
            key, label = matched
            if start > pos:
                parts.append({"t": "text", "v": text[pos:start]})
            parts.append({"t": "ref", "key": key, "shown": tok, "label": label})
            citations.append({"key": key, "shown": tok})
            passed += 1
            total += 1
            pos = end
        elif core in benign:
            continue
        else:
            total += 1
            problems.append(f"도구 미근거 숫자 감지: {tok}")

    if pos < len(text):
        parts.append({"t": "text", "v": text[pos:]})
    if not parts:
        parts = [{"t": "text", "v": text}]

    return {
        "parts": parts,
        "citations": citations,
        "guard": {
            "passed": passed,
            "total": total,
            "ok": len(problems) == 0,
            "problems": problems,
        },
    }


# 보상 가정 실험 계산 도구
def tool_simulate_whatif(alley_id: str, amount: int, uptake_pct: float, avg_spend: int) -> dict[str, Any]:
    b = load_bundle()
    conv = b["forecast"]["assumptions"]["conversion"]
    entry = next((a for a in b["forecast"]["alleys"] if a["alleyId"] == alley_id), b["forecast"]["alleys"][0])
    passers = sum(s["p50"] for s in entry["series"] if to_min("21:00") <= to_min(s["time"]) < to_min("23:00"))
    off = round(passers * conv)
    eff_uptake = 0.0 if amount == 0 else uptake_pct / 100.0
    on = round(passers * (conv + eff_uptake))
    added = max(0, on - off)
    return {
        "alleyId": alley_id,
        "passers": passers,
        "withoutReward": off,
        "withReward": on,
        "addedCustomers": added,
        "minBudget": added * amount,
        "maxBudget": on * amount,
        "estimatedSales": added * avg_spend,
        "vsBaselineText": signed_pct(((on - off) / off * 100) if off > 0 else 0),
    }
