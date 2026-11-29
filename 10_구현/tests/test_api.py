# FastAPI 멀티 에이전트 백엔드 자동 테스트: 상태, 5단계 스트림, 코치 숫자 검사, 가정 실험
from __future__ import annotations

import os
import sys
from pathlib import Path

# 단위 테스트는 외부 Ollama·서울시 API 서버 상태와 무관하게 결정론적으로 검증
os.environ.setdefault("OLLAMA_DISABLED", "1")
os.environ.setdefault("SEOUL_API_DISABLED", "1")

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1] / "src"
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from service.api.main import app  # noqa: E402
from service.api.tools import verify_llm_text  # noqa: E402

client = TestClient(app)


# 1. 헬스 체크와 5개 에이전트 목록
def test_health():
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True
    assert len(body["agents"]) == 5


# 2. 5단계 멀티 에이전트 실행과 도구 호출·숫자 검사 통과 확인
def test_agent_pipeline_run():
    r = client.get("/api/agent/run", params={"eventId": "ev-a", "alleyId": "al-gwanghui", "usualClose": "22:00"})
    assert r.status_code == 200
    events = r.json()["events"]
    types = [e["type"] for e in events]
    assert "pipeline_start" in types
    assert "pipeline_complete" in types
    assert types.count("agent_done") == 5
    guard_ev = next(e for e in events if e["type"] == "guard_check")
    assert guard_ev["guard"]["ok"] is True
    assert guard_ev["guard"]["passed"] == guard_ev["guard"]["total"]


# 3. SSE 스트림 엔드포인트 응답 형식 확인
def test_agent_pipeline_stream():
    with client.stream("GET", "/api/agent/run/stream", params={"alleyId": "al-gwanghui"}) as r:
        assert r.status_code == 200
        assert "text/event-stream" in r.headers["content-type"]
        raw = "".join(r.iter_text())
        assert '"pipeline_start"' in raw
        assert '"pipeline_complete"' in raw


# 4. 상인 코치 질의 및 마감 시각 커스텀 반영 + 숫자 검사 통과
def test_coach_endpoint():
    r = client.post("/api/agent/coach", json={"question": "몇 시까지 열까요?", "alleyId": "al-gwanghui", "usualClose": "21:30"})
    assert r.status_code == 200
    body = r.json()
    assert body["intent"] == "close"
    assert body["guard"]["ok"] is True
    assert body["guard"]["total"] >= 3


# 5. 보상 가정 실험 계산 검증
def test_whatif_endpoint():
    r = client.post("/api/whatif", json={"alleyId": "al-gwanghui", "amount": 2000, "uptakePct": 2.0, "avgSpend": 15000})
    assert r.status_code == 200
    body = r.json()
    assert body["withReward"] > body["withoutReward"]
    assert body["estimatedSales"] == body["addedCustomers"] * 15000


# 6. Ollama 자유 생성 문장에 대한 숫자 환각 검사(통과 케이스 + 미근거 숫자 차단 케이스)
def test_verify_llm_text_guard():
    specs = {
        "extendUntil": ("23:00", "연장 권장 시각"),
        "extraCustomers": ("42명", "추가 예상 손님"),
        "vsBaselinePct": ("+34%", "평소 대비 증감"),
    }
    ok_res = verify_llm_text("오늘은 평소 대비 +34% 늘어나 23:00까지 열면 손님 42명을 더 만날 수 있어요.", specs)
    assert ok_res["guard"]["ok"] is True
    assert ok_res["guard"]["passed"] == 3
    assert any(p["t"] == "ref" and p["key"] == "extraCustomers" for p in ok_res["parts"])

    bad_res = verify_llm_text("23:00까지 열면 매출 950,000원과 손님 42명이 늘어나요.", specs)
    assert bad_res["guard"]["ok"] is False
    assert len(bad_res["guard"]["problems"]) == 1
    assert "950,000원" in bad_res["guard"]["problems"][0]


# 7. 서울시 Open API 미연결 시 예시 모드 응답 및 상인 연장 확정 -> 시민 가이드 동기화 확인
def test_seoul_live_and_commitments():
    r = client.get("/api/seoul/live")
    assert r.status_code == 200
    body = r.json()
    assert body["source"] in ("sample", "live", "error")

    post = client.post(
        "/api/merchant/commitments",
        json={
            "id": "test-store",
            "alleyId": "al-gwanghui",
            "storeName": "광희동 테스트 카페",
            "category": "카페·디저트",
            "openUntil": "22:30",
            "usualClose": "22:00",
            "nightPass": True,
            "tags": ["연장 확정", "조용한 카페"],
        },
    )
    assert post.status_code == 200
    assert any(it["storeName"] == "광희동 테스트 카페" for it in post.json()["items"])

    listed = client.get("/api/merchant/commitments").json()["items"]
    assert any(it["id"] == "test-store" for it in listed)
