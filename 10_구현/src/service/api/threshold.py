# 연장 영업 기준선(N명이 약속하면 연장) + 시민 A/B 무작위 배정 + 효과 집계
# 설계: 02_제품/02_기준선_프로토타입_설계.md. 상태는 JSON 파일 1개에 저장한다.
from __future__ import annotations

import hashlib
import json
import math
import os
import random
import secrets
from datetime import datetime, timedelta
from pathlib import Path
from threading import Lock
from typing import Any

from .seoul_openapi import KST, ROOT

_STATE_PATH = Path(os.environ.get("THRESHOLD_STATE_PATH", ROOT / "11_실험" / "artifacts" / "threshold_state.json"))
_state: dict[str, Any] = {"thresholds": {}, "exposures": {}, "visits": []}
_lock = Lock()


# 파일에서 상태 읽기 (없거나 깨졌으면 빈 상태)
def _load() -> None:
    global _state
    try:
        _state = json.loads(_STATE_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        pass


# 상태를 파일에 쓰기
def _save() -> None:
    try:
        _STATE_PATH.parent.mkdir(parents=True, exist_ok=True)
        pending = _STATE_PATH.with_suffix(".tmp")
        pending.write_text(json.dumps(_state, ensure_ascii=False), encoding="utf-8")
        pending.replace(_STATE_PATH)
    except OSError:
        pass  # 저장 실패해도 메모리 상태로 데모는 계속된다


_load()


# 테스트용 초기화
def reset_state() -> None:
    global _state
    with _lock:
        _state = {"thresholds": {}, "exposures": {}, "visits": []}


def _now() -> datetime:
    return datetime.now(KST)


# 기준선 상태 판정: 약속 인원이 N 이상이면 확정, 기한이 지나면 미성사, 아니면 모집 중
def threshold_status(th: dict[str, Any], now: datetime | None = None) -> str:
    if pledged_count(th) >= th["need"]:
        return "confirmed"
    if (now or _now()) > datetime.fromisoformat(th["deadline"]):
        return "expired"
    return "open"


def pledged_count(th: dict[str, Any]) -> int:
    return sum(p["party"] for p in th["pledges"])


# 화면에 내보낼 형태 (계산 필드 포함)
def _view(th: dict[str, Any]) -> dict[str, Any]:
    return {
        **th,
        "pledges": [p.copy() for p in th["pledges"]],
        "pledged": pledged_count(th),
        "status": threshold_status(th),
    }


# 상인이 기준선을 건다. 같은 가게(id)가 다시 걸면 새로 시작한다
def create_threshold(item: dict[str, Any]) -> dict[str, Any]:
    tid = str(item.get("id") or f"th-{secrets.token_hex(3)}")
    window = int(item.get("windowMin") or 90)
    th = {
        "id": tid,
        "eventId": str(item.get("eventId") or "ev-c"),
        "alleyId": str(item.get("alleyId") or "al-gwanghui"),
        "storeName": str(item.get("storeName") or "우리 골목 가게").strip(),
        "category": str(item.get("category") or "호프·야식"),
        "need": max(1, int(item.get("need") or 8)),
        "openUntil": str(item.get("openUntil") or "23:00"),
        "usualClose": str(item.get("usualClose") or "22:00"),
        "deadline": (_now() + timedelta(minutes=window)).isoformat(),
        "pledges": [],
    }
    with _lock:
        _state["thresholds"][tid] = th
        _save()
        return _view(th)


def list_thresholds() -> list[dict[str, Any]]:
    with _lock:
        return [_view(th) for th in _state["thresholds"].values()]


def list_confirmed_commitments() -> list[dict[str, Any]]:
    with _lock:
        return [
            {
                "id": th["id"],
                "eventId": th["eventId"],
                "source": "threshold",
                "alleyId": th["alleyId"],
                "storeName": th["storeName"],
                "category": th["category"],
                "openUntil": th["openUntil"],
                "usualClose": th["usualClose"],
                "nightPass": True,
                "tags": ["연장 확정", f"약속 {pledged_count(th)}명"],
                "confirmedAt": th.get("confirmedAt", ""),
            }
            for th in _state["thresholds"].values()
            if threshold_status(th) == "confirmed"
        ]


# 시민 ID로 A/B 결정 (같은 사람은 항상 같은 군)
def assign_arm(citizen_id: str) -> str:
    return "B" if int(hashlib.sha256(citizen_id.encode()).hexdigest(), 16) % 2 else "A"


# 시민이 가이드를 연 순간 노출 1회 기록 (시민×행사당 한 번만). 데모용 arm 고정 허용
def record_exposure(citizen_id: str, event_id: str, force_arm: str | None = None) -> str:
    key = f"{event_id}:{citizen_id}"
    with _lock:
        if key not in _state["exposures"]:
            demo = force_arm in ("A", "B")
            arm = force_arm if demo else assign_arm(citizen_id)
            _state["exposures"][key] = {"citizenId": citizen_id, "eventId": event_id, "arm": arm, "demo": demo}
            _save()
        return _state["exposures"][key]["arm"]


# 시민 약속. 처음 도달한 시각을 저장해 시민 가이드의 연장 확정 목록에 보여 준다.
def add_pledge(threshold_id: str, citizen_id: str, party: int = 1) -> dict[str, Any]:
    with _lock:
        th = _state["thresholds"][threshold_id]
        existing = next((p for p in th["pledges"] if p["citizenId"] == citizen_id), None)
        if existing is not None:
            return {"pledge": existing.copy(), "threshold": _view(th)}

        now = _now()
        status = threshold_status(th, now)
        if status == "expired":
            raise ValueError("약속 기한이 지났어요")
        if status == "confirmed":
            raise ValueError("연장 영업이 이미 확정됐어요")

        exp = _state["exposures"].get(f"{th['eventId']}:{citizen_id}")
        pledge = {
            "code": f"N{secrets.token_hex(4).upper()}",
            "citizenId": citizen_id,
            "party": min(4, max(1, int(party))),
            "arm": exp["arm"] if exp else "B",
            "visited": False,
        }
        th["pledges"].append(pledge)
        if threshold_status(th, now) == "confirmed":
            th["confirmedAt"] = now.strftime("%H:%M")
        _save()
        return {"pledge": pledge.copy(), "threshold": _view(th)}


# 시연용: 기준 인원 N-1명까지 가상 약속을 채운다
def prefill(threshold_id: str) -> dict[str, Any]:
    with _lock:
        th = _state["thresholds"][threshold_id]
        if threshold_status(th) != "open":
            raise ValueError("모집 중인 기준선만 시연용으로 채울 수 있어요")
        for index in range(th["need"] - 1 - pledged_count(th)):
            th["pledges"].append({
                "code": f"S{index + 1:03d}", "citizenId": f"sim-{index}",
                "party": 1, "arm": "B", "visited": False, "simulated": True,
            })
        _save()
        return _view(th)


# 상인이 번호표를 확인하면 방문 1건 기록
def confirm_visit(code: str) -> dict[str, Any]:
    with _lock:
        for th in _state["thresholds"].values():
            for p in th["pledges"]:
                if p["code"] != code:
                    continue
                if p.get("simulated"):
                    raise ValueError("자동으로 채운 시연용 번호표는 확인할 수 없어요")
                if threshold_status(th) != "confirmed":
                    raise ValueError("연장 영업이 확정된 뒤에 방문을 확인할 수 있어요")
                if not p["visited"]:
                    p["visited"] = True
                    exp = _state["exposures"].get(f"{th['eventId']}:{p['citizenId']}", {})
                    demo = exp.get("demo", False) or any(other.get("simulated") for other in th["pledges"])
                    _state["visits"].append({
                        "citizenId": p["citizenId"], "eventId": th["eventId"], "arm": p["arm"], "demo": demo,
                    })
                    _save()
                return {"pledge": p.copy(), "threshold": _view(th)}
        raise KeyError(code)


# 두 군 비교: 초대 100명당 방문, 차이, 95% 신뢰구간(두 비율 정규근사)
def compare_arms(n_a: int, x_a: int, n_b: int, x_b: int) -> dict[str, Any]:
    p_a = x_a / n_a if n_a else 0.0
    p_b = x_b / n_b if n_b else 0.0
    d = p_b - p_a
    se = math.sqrt((p_a * (1 - p_a) / n_a if n_a else 0) + (p_b * (1 - p_b) / n_b if n_b else 0))
    return {
        "A": {"exposed": n_a, "visits": x_a, "per100": round(100 * p_a, 1)},
        "B": {"exposed": n_b, "visits": x_b, "per100": round(100 * p_b, 1)},
        "diffPer100": round(100 * d, 1),
        "ci95": [round(100 * (d - 1.96 * se), 1), round(100 * (d + 1.96 * se), 1)],
    }


# 일반 배정 참여자의 방문만 집계한다. 출처가 없는 과거 노출·기록은 비교에서 제외한다.
def live_summary(event_id: str) -> dict[str, Any]:
    with _lock:
        arms = {
            e["citizenId"]: e["arm"]
            for e in _state["exposures"].values()
            if e["eventId"] == event_id and e.get("demo") is False
        }
        visited = {
            v["citizenId"]
            for v in _state["visits"]
            if v["eventId"] == event_id and v.get("demo") is False and v["citizenId"] in arms
        }
        n = {a: sum(1 for x in arms.values() if x == a) for a in "AB"}
        x = {a: sum(1 for c in visited if arms[c] == a) for a in "AB"}
        return {**compare_arms(n["A"], x["A"], n["B"], x["B"]), "simulated": False}


def demo_summary(event_id: str) -> dict[str, int]:
    with _lock:
        visitors = {v["citizenId"] for v in _state["visits"] if v["eventId"] == event_id and v.get("demo")}
        return {"confirmedVisits": len(visitors)}


# 예선용 시뮬레이션: 고정 seed, 가정한 방문률(A 6%, B 11%)을 화면에 같이 밝힌다
SIM_ASSUMPTION = {"exposedPerArm": 400, "pA": 0.06, "pB": 0.11, "seed": 24}


def simulated_summary(event_id: str) -> dict[str, Any]:
    a = SIM_ASSUMPTION
    rng = random.Random(f"{a['seed']}:{event_id}")
    n = a["exposedPerArm"]
    x_a = sum(rng.random() < a["pA"] for _ in range(n))
    x_b = sum(rng.random() < a["pB"] for _ in range(n))
    return {**compare_arms(n, x_a, n, x_b), "simulated": True, "assumption": a}
