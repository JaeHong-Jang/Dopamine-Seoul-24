# 서울시 열린데이터광장 Open API 실시간 연동 모듈 (OA-21285 실시간 도시데이터 · OA-15486 문화행사 · OA-15493 따릉이)
# 키가 없으면 정직하게 미연결(예시 모드) 상태를 반환하고, 키가 있으면 실제 서울시 API를 호출해 캐시한다.
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone, timedelta
from pathlib import Path
from typing import Any

KST = timezone(timedelta(hours=9))
ROOT = Path(__file__).resolve().parents[4]
_CACHE_TTL_SEC = 120.0

_runtime: dict[str, Any] = {
    "key": None,
    "cache_at": 0.0,
    "cache_key": None,
    "snapshot": None,
}

# 상인 연장 영업 확정 상태(인메모리, 시민 야간 가이드와 실시간 동기화)
_commitments: list[dict[str, Any]] = []


def _read_dotenv_key() -> str:
    env_file = ROOT / ".env"
    if not env_file.exists():
        return ""
    try:
        for line in env_file.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line.startswith("SEOUL_OPENDATA_KEY="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    except OSError:
        return ""
    return ""


def get_seoul_api_key() -> str:
    if os.getenv("SEOUL_API_DISABLED", "").strip() in ("1", "true", "yes"):
        return ""
    if _runtime["key"]:
        return str(_runtime["key"]).strip()
    env_val = (os.getenv("SEOUL_OPENDATA_KEY") or os.getenv("SEOUL_OPEN_API_KEY") or "").strip()
    if env_val:
        return env_val
    return _read_dotenv_key()


def set_seoul_api_key(key: str) -> None:
    clean = key.strip()
    _runtime["key"] = clean or None
    _runtime["cache_at"] = 0.0
    _runtime["snapshot"] = None


def _get_json(url: str, timeout: float = 5.0) -> dict[str, Any] | None:
    req = urllib.request.Request(url, headers={"User-Agent": "NightAlleyForecast/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status != 200:
                return None
            return json.loads(resp.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError):
        return None


def _fetch_citydata(key: str, area: str = "동대문 관광특구") -> dict[str, Any] | None:
    encoded = urllib.parse.quote(area)
    url = f"http://openapi.seoul.go.kr:8088/{key}/json/citydata/1/5/{encoded}"
    data = _get_json(url)
    if not data:
        return None
    cd = data.get("CITYDATA")
    if not isinstance(cd, dict):
        return None

    live_list = cd.get("LIVE_PPLTN_STTS") or []
    ppl = live_list[0] if isinstance(live_list, list) and live_list else {}
    weather_list = cd.get("WEATHER_STTS") or []
    w = weather_list[0] if isinstance(weather_list, list) and weather_list else {}
    ev_list = cd.get("EVENT_STTS") or []
    ddp_events = [
        {
            "title": str(e.get("EVENT_NM") or ""),
            "place": str(e.get("EVENT_PLACE") or ""),
            "period": str(e.get("EVENT_PERIOD") or ""),
        }
        for e in (ev_list if isinstance(ev_list, list) else [])[:5]
        if e.get("EVENT_NM")
    ]
    r20 = float(ppl.get("PPLTN_RATE_20") or 0)
    r30 = float(ppl.get("PPLTN_RATE_30") or 0)
    youth_pct = round(r20 + r30, 1) if (r20 or r30) else None
    non_res = float(ppl["NON_RESNT_PPLTN_RATE"]) if ppl.get("NON_RESNT_PPLTN_RATE") else None

    return {
        "areaName": cd.get("AREA_NM") or area,
        "congestLevel": ppl.get("AREA_CONGEST_LVL") or "정보 없음",
        "congestMsg": ppl.get("AREA_CONGEST_MSG") or "",
        "ppltnMin": int(ppl["AREA_PPLTN_MIN"]) if str(ppl.get("AREA_PPLTN_MIN", "")).isdigit() else None,
        "ppltnMax": int(ppl["AREA_PPLTN_MAX"]) if str(ppl.get("AREA_PPLTN_MAX", "")).isdigit() else None,
        "ppltnTime": ppl.get("PPLTN_TIME") or "",
        "nonResidentPct": non_res,
        "youth2030Pct": youth_pct,
        "temp": w.get("TEMP"),
        "precipitation": w.get("PRECIPITATION") or "",
        "pm25Index": w.get("PM25_INDEX") or "",
        "ddpEvents": ddp_events,
    }


def _fetch_events(key: str) -> list[dict[str, Any]]:
    url = f"http://openapi.seoul.go.kr:8088/{key}/json/culturalEventInfo/1/30/"
    data = _get_json(url)
    if not data:
        return []
    rows = (data.get("culturalEventInfo") or {}).get("row") or []
    out: list[dict[str, Any]] = []
    for r in rows:
        guname = str(r.get("GUNAME") or "")
        place = str(r.get("PLACE") or "")
        title = str(r.get("TITLE") or "")
        if any(k in (guname + place + title) for k in ("중구", "동대문", "DDP", "종로")):
            out.append({
                "title": title,
                "place": place,
                "gu": guname,
                "date": str(r.get("DATE") or ""),
                "category": str(r.get("CODENAME") or ""),
            })
        if len(out) >= 5:
            break
    return out


def _fetch_bikes(key: str) -> list[dict[str, Any]]:
    url = f"http://openapi.seoul.go.kr:8088/{key}/json/bikeList/1/1000/"
    data = _get_json(url, timeout=6.0)
    if not data:
        return []
    rows = (data.get("rentBikeStatus") or {}).get("row") or []
    priority = ("동대문역사문화공원", "DDP", "광희", "신당", "장충", "동대문")
    found: list[tuple[int, dict[str, Any]]] = []
    for r in rows:
        name = str(r.get("stationName") or "")
        rank = next((i for i, k in enumerate(priority) if k in name), None)
        if rank is not None:
            cnt_raw = str(r.get("parkingBikeTotCnt") or "0")
            rack_raw = str(r.get("rackTotCnt") or "0")
            found.append((
                rank,
                {
                    "stationName": name,
                    "bikesAvailable": int(cnt_raw) if cnt_raw.isdigit() else 0,
                    "rackTotal": int(rack_raw) if rack_raw.isdigit() else 0,
                },
            ))
    found.sort(key=lambda x: (x[0], -x[1]["bikesAvailable"]))
    return [x[1] for x in found[:6]]


# 서울시 Open API 실시간 스냅샷 조회 (키 미설정 시 예시 모드 안내 반환)
def fetch_seoul_live(force: bool = False) -> dict[str, Any]:
    key = get_seoul_api_key()
    if not key:
        return {
            "connected": False,
            "hasKey": False,
            "source": "sample",
            "fetchedAt": None,
            "citydata": None,
            "events": [],
            "bikes": [],
            "error": None,
        }

    now = time.monotonic()
    if not force and _runtime["snapshot"] and _runtime["cache_key"] == key and (now - _runtime["cache_at"]) < _CACHE_TTL_SEC:
        return _runtime["snapshot"]

    citydata = _fetch_citydata(key)
    events = _fetch_events(key)
    bikes = _fetch_bikes(key)
    ok = bool(citydata or events or bikes)

    snap = {
        "connected": ok,
        "hasKey": True,
        "source": "live" if ok else "error",
        "fetchedAt": datetime.now(KST).strftime("%Y-%m-%d %H:%M:%S KST"),
        "citydata": citydata,
        "events": events,
        "bikes": bikes,
        "error": None if ok else "서울시 Open API 응답을 가져오지 못했습니다. 인증키와 네트워크 연결을 확인해 주세요.",
    }
    _runtime["cache_at"] = now
    _runtime["cache_key"] = key
    _runtime["snapshot"] = snap
    return snap


# 상인 오늘 밤 연장 확정 목록 조회·등록
def list_commitments() -> list[dict[str, Any]]:
    return list(_commitments)


def upsert_commitment(item: dict[str, Any]) -> list[dict[str, Any]]:
    global _commitments
    store_id = str(item.get("id") or f"m-{len(_commitments) + 1}")
    record = {
        "id": store_id,
        "alleyId": str(item.get("alleyId") or "al-gwanghui"),
        "storeName": str(item.get("storeName") or "우리 골목 가게").strip(),
        "category": str(item.get("category") or "호프·야식"),
        "openUntil": str(item.get("openUntil") or "22:30"),
        "usualClose": str(item.get("usualClose") or "22:00"),
        "nightPass": bool(item.get("nightPass", True)),
        "tags": list(item.get("tags") or ["연장 확정"]),
        "confirmedAt": datetime.now(KST).strftime("%H:%M"),
    }
    _commitments = [c for c in _commitments if c["id"] != store_id]
    _commitments.insert(0, record)
    return list(_commitments)
