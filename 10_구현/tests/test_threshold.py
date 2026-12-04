# 연장 영업 기준선 상태 전이 + A/B 집계 수식 검증
from __future__ import annotations

import os
import sys
from datetime import timedelta
from pathlib import Path

import pytest

os.environ.setdefault("OLLAMA_DISABLED", "1")
os.environ.setdefault("SEOUL_API_DISABLED", "1")

from fastapi.testclient import TestClient

ROOT = Path(__file__).resolve().parents[1] / "src"
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from service.api import threshold as th  # noqa: E402
from service.api.main import app  # noqa: E402

client = TestClient(app)


# 1. 미달 → 도달: 약속이 N에 닿는 순간 확정되고 연장 확정 목록에 올라간다
def test_open_to_confirmed_promotes_commitment():
    th.reset_state()
    t = client.post("/api/merchant/threshold", json={"id": "th-test", "need": 3}).json()
    assert t["status"] == "open" and t["pledged"] == 0
    client.post("/api/experiment/exposure", json={"citizenId": "c1", "arm": "B"})
    r = client.post("/api/pledge", json={"thresholdId": "th-test", "citizenId": "c1", "party": 2}).json()
    assert r["threshold"]["status"] == "open"
    code = r["pledge"]["code"]
    assert client.post(f"/api/pledge/{code}/visit").status_code == 409
    # 같은 브라우저가 요청을 다시 보내도 기준선을 채우지 않는다.
    repeated = client.post("/api/pledge", json={"thresholdId": "th-test", "citizenId": "c1", "party": 4}).json()
    assert repeated["pledge"]["code"] == code
    assert repeated["threshold"]["pledged"] == 2
    assert not any(c["id"] == "th-test" for c in client.get("/api/merchant/commitments").json()["items"])
    r = client.post("/api/pledge", json={"thresholdId": "th-test", "citizenId": "c2", "party": 1}).json()
    assert r["threshold"]["status"] == "confirmed"
    assert client.post("/api/pledge", json={"thresholdId": "th-test", "citizenId": "c3"}).status_code == 409
    assert client.post("/api/pledge", json={"thresholdId": "th-test", "citizenId": "c1"}).json()["pledge"]["code"] == code
    assert client.post(f"/api/pledge/{code}/visit").status_code == 200


def test_commitment_is_derived_from_saved_state_and_disappears_on_reset():
    th.reset_state()
    client.post("/api/merchant/commitments", json={"id": "merchant-manual"})
    body = {"id": "th-saved", "eventId": "ev-c", "need": 1}
    client.post("/api/merchant/threshold", json=body)
    client.post("/api/pledge", json={"thresholdId": "th-saved", "citizenId": "visitor"})

    th.reset_state()
    th._load()
    items = {c["id"]: c for c in client.get("/api/merchant/commitments").json()["items"]}
    assert items["th-saved"]["eventId"] == "ev-c"
    assert items["th-saved"]["source"] == "threshold"
    assert items["th-saved"]["confirmedAt"]
    assert "merchant-manual" in items

    client.post("/api/merchant/threshold", json=body)
    items = {c["id"] for c in client.get("/api/merchant/commitments").json()["items"]}
    assert "th-saved" not in items
    assert "merchant-manual" in items


# 2. 기한 초과: 미달이면 미성사, 이후 약속은 409
def test_expired():
    th.reset_state()
    t = th.create_threshold({"id": "th-old", "need": 5})
    stored = th._state["thresholds"]["th-old"]
    assert th.threshold_status(stored, th._now() + timedelta(minutes=91)) == "expired"
    stored["deadline"] = (th._now() - timedelta(minutes=1)).isoformat()
    assert client.post("/api/pledge", json={"thresholdId": t["id"], "citizenId": "c1"}).status_code == 409
    assert client.post(f"/api/merchant/threshold/{t['id']}/prefill").status_code == 409


# 3. 집계 수식: 손계산 값과 비교 (A 400명 중 24, B 400명 중 44)
def test_compare_arms_math():
    s = th.compare_arms(400, 24, 400, 44)
    assert s["A"]["per100"] == 6.0 and s["B"]["per100"] == 11.0
    assert s["diffPer100"] == 5.0
    # se = sqrt(.06*.94/400 + .11*.89/400) = 0.019641 → ±3.85%p → [1.15, 8.85]
    assert s["ci95"] == [1.2, 8.8]


# 4. 실제 기록 집계: 방문 확인된 약속만, 노출 군 기준으로 센다
def test_live_summary_counts_visits_by_arm(monkeypatch):
    th.reset_state()
    monkeypatch.setattr(th, "assign_arm", lambda citizen_id: citizen_id[0].upper())
    client.post("/api/merchant/threshold", json={"id": "th-v", "need": 1})
    for cid in ("a1", "a2", "b1", "b2"):
        client.post("/api/experiment/exposure", json={"citizenId": cid})
    code = client.post("/api/pledge", json={"thresholdId": "th-v", "citizenId": "b1"}).json()["pledge"]["code"]
    client.post(f"/api/pledge/{code}/visit")
    client.post(f"/api/pledge/{code}/visit")  # 중복 확인은 한 번만
    live = client.get("/api/experiment/summary").json()["live"]
    assert live["A"] == {"exposed": 2, "visits": 0, "per100": 0.0}
    assert live["B"] == {"exposed": 2, "visits": 1, "per100": 50.0}


@pytest.mark.parametrize("seeded", [False, True])
def test_demo_checkins_are_counted_separately(monkeypatch, seeded):
    th.reset_state()
    monkeypatch.setattr(th, "assign_arm", lambda _citizen_id: "B")
    client.post("/api/merchant/threshold", json={"id": "th-demo", "need": 3 if seeded else 1})

    client.post("/api/experiment/exposure", json={"citizenId": "regular"})
    exposure = {"citizenId": "demo-citizen"}
    if seeded:
        fake = client.post("/api/merchant/threshold/th-demo/prefill").json()
        assert fake["pledged"] == 2
    else:
        exposure["arm"] = "B"
    client.post("/api/experiment/exposure", json=exposure)

    ticket = client.post("/api/pledge", json={"thresholdId": "th-demo", "citizenId": "demo-citizen"}).json()
    code = ticket["pledge"]["code"]
    assert ticket["threshold"]["status"] == "confirmed"
    if seeded:
        fake_code = fake["pledges"][0]["code"]
        assert client.post(f"/api/pledge/{fake_code}/visit").status_code == 409
    assert client.post(f"/api/pledge/{code}/visit").status_code == 200
    assert client.post(f"/api/pledge/{code}/visit").status_code == 200

    summary = client.get("/api/experiment/summary").json()
    exposed = 2 if seeded else 1
    assert summary["live"]["B"] == {"exposed": exposed, "visits": 0, "per100": 0.0}
    assert summary["demo"] == {"confirmedVisits": 1}


# 5. 시뮬레이션은 고정 seed라 매번 같고, 라벨이 붙는다
def test_simulated_is_deterministic_and_labeled():
    a, b = th.simulated_summary("ev-c"), th.simulated_summary("ev-c")
    assert a == b and a["simulated"] is True and a["A"]["exposed"] == 400
