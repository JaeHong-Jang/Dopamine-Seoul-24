# FastAPI 멀티 에이전트 백엔드 진입점: Ollama 로컬 LLM + SSE 에이전트 파이프라인 + 상인 코치
from __future__ import annotations

from fastapi import FastAPI, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from .data_loader import load_bundle
from .ollama_client import discover_ollama, set_selected_model
from .orchestrator import (
    answer_merchant_question,
    current_agent_info,
    current_agent_mode,
    run_pipeline_events,
    sse_format,
)
from .seoul_openapi import fetch_seoul_live, list_commitments, set_seoul_api_key, upsert_commitment
from .tools import tool_collect_city_status, tool_forecast_alley_flow, tool_measure_event_spill, tool_simulate_whatif

app = FastAPI(title="골목 밤예보 Multi-Agent API", version="0.3.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class CoachRequest(BaseModel):
    question: str
    alleyId: str = "al-gwanghui"
    usualClose: str | None = None
    model: str | None = None


class WhatIfRequest(BaseModel):
    alleyId: str = "al-gwanghui"
    amount: int = 2000
    uptakePct: float = 2.0
    avgSpend: int = 15000


class ModelSelectRequest(BaseModel):
    model: str


class SeoulKeyRequest(BaseModel):
    apiKey: str


class CommitmentRequest(BaseModel):
    id: str | None = None
    alleyId: str = "al-gwanghui"
    storeName: str = "광희동 심야 포차 (내 가게)"
    category: str = "호프·야식"
    openUntil: str = "22:30"
    usualClose: str = "22:00"
    nightPass: bool = True
    tags: list[str] = ["연장 확정", "혼밥·1인"]


# 서버 상태 및 실행 모드(ollama live / rules) 확인
@app.get("/api/health")
def health(refresh: bool = Query(default=False)):
    b = load_bundle()
    info = current_agent_info(force_refresh=refresh)
    return {
        "ok": True,
        "mode": info["mode"],
        "provider": info["provider"],
        "model": info["model"],
        "availableModels": info["availableModels"],
        "ollamaUrl": info["ollamaUrl"],
        "dataKind": b["site"]["meta"]["kind"],
        "site": b["site"]["site"]["name"],
        "agents": ["collector", "forecaster", "coach", "detour", "reporter"],
    }


# Ollama 사용 가능 모델 목록 조회
@app.get("/api/ollama/models")
def ollama_models():
    return discover_ollama(force=True)


# Ollama 활성 모델 전환
@app.post("/api/ollama/model")
def select_ollama_model(req: ModelSelectRequest):
    ol = set_selected_model(req.model)
    info = current_agent_info()
    return {"ok": ol["available"], **info}


# 대시보드 초기 요약(수집 상태 + 선택 골목 예보 + 최근 실측)
@app.get("/api/overview")
def overview(eventId: str | None = Query(default=None), alleyId: str = Query(default="al-gwanghui")):
    return {
        "mode": current_agent_mode(),
        "collector": tool_collect_city_status(eventId),
        "forecast": tool_forecast_alley_flow(alleyId),
        "spill": tool_measure_event_spill(eventId),
    }


# 5단계 멀티 에이전트 SSE 실시간 스트림
@app.get("/api/agent/run/stream")
async def stream_agent_pipeline(
    eventId: str | None = Query(default=None),
    alleyId: str = Query(default="al-gwanghui"),
    usualClose: str = Query(default="22:00"),
    model: str | None = Query(default=None),
):
    async def gen():
        async for ev in run_pipeline_events(
            event_id=eventId,
            alley_id=alleyId,
            usual_close=usualClose,
            model=model,
        ):
            yield sse_format(ev)

    return StreamingResponse(gen(), media_type="text/event-stream")


# 5단계 멀티 에이전트 단건 JSON 실행 (테스트·비스트리밍 클라이언트용)
@app.get("/api/agent/run")
async def run_agent_pipeline(
    eventId: str | None = Query(default=None),
    alleyId: str = Query(default="al-gwanghui"),
    usualClose: str = Query(default="22:00"),
    model: str | None = Query(default=None),
):
    events = [
        ev
        async for ev in run_pipeline_events(
            event_id=eventId,
            alley_id=alleyId,
            usual_close=usualClose,
            step_delay=0,
            model=model,
        )
    ]
    return {"mode": current_agent_mode(), "events": events}


# 상인 코치 질의 응답(Ollama LLM + 숫자 환각 자동 검사)
@app.post("/api/agent/coach")
def coach_ask(req: CoachRequest):
    return answer_merchant_question(req.question, req.alleyId, req.usualClose, req.model)


# 보상 가정 실험 계산
@app.post("/api/whatif")
def whatif(req: WhatIfRequest):
    return tool_simulate_whatif(req.alleyId, req.amount, req.uptakePct, req.avgSpend)


# 서울시 열린데이터광장 실시간 연동 상태 및 데이터 조회
@app.get("/api/seoul/live")
def seoul_live(refresh: bool = Query(default=False)):
    return fetch_seoul_live(force=refresh)


# 서울시 Open API 인증키 런타임 등록 및 즉시 연결 테스트
@app.post("/api/seoul/key")
def seoul_set_key(req: SeoulKeyRequest):
    set_seoul_api_key(req.apiKey)
    return fetch_seoul_live(force=True)


# 상인 오늘 밤 연장 확정 목록 조회 (시민 야간 가이드 실시간 연동)
@app.get("/api/merchant/commitments")
def get_commitments():
    return {"items": list_commitments()}


# 상인 오늘 밤 연장 확정 등록
@app.post("/api/merchant/commitments")
def add_commitment(req: CommitmentRequest):
    items = upsert_commitment(req.model_dump())
    return {"ok": True, "items": items}
