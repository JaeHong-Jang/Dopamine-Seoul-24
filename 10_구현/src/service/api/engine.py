# 예측·측정 엔진: 숫자는 오직 이 결정론적 모듈에서만 계산한다 (에이전트 숫자 환각 차단).
from __future__ import annotations

import math
from typing import Any

SLOT_MIN = 30
LIFT_RATIO = 1.15
SPILL_START_MIN = 20


# 밤 기준 분 변환: 정오 전 시각(00:00~11:59)은 다음 날로 본다.
def to_min(hhmm: str) -> int:
    h, m = (int(x) for x in hhmm.split(":"))
    v = h * 60 + m
    return v + 24 * 60 if v < 12 * 60 else v


# 분 -> HH:MM 문자열
def fmt_min(total_min: int) -> str:
    m = total_min % (24 * 60)
    return f"{m // 60:02d}:{m % 60:02d}"


# +12% / -3% 형식
def signed_pct(v: float) -> str:
    r = round(v)
    return f"+{r}%" if r > 0 else f"{r}%"


# 거리 띠별 시각별 평균 증감(%) 시계열을 계산한다.
def band_series(replay: dict[str, Any], cells: list[dict[str, Any]], bands: list[dict[str, Any]]) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    delta_map = replay["deltaPct"]
    times = replay["times"]
    for band in bands:
        b_min = band["min"]
        b_max = band["max"]
        members = [
            c for c in cells
            if c["distanceM"] >= b_min and (b_max is None or c["distanceM"] < b_max) and c["id"] in delta_map
        ]
        if not members:
            continue
        vals = [
            round(sum(delta_map[c["id"]][i] for c in members) / len(members), 1)
            for i in range(len(times))
        ]
        rows.append({"band": band, "values": vals})
    return rows


# 종료 20분 뒤부터 250~750m 띠 평균이 최대인 시각 인덱스를 찾는다.
def peak_spill_index(replay: dict[str, Any], cells: list[dict[str, Any]], bands: list[dict[str, Any]], event: dict[str, Any]) -> int | None:
    outer = [
        r for r in band_series(replay, cells, bands)
        if r["band"]["min"] >= 250 and r["band"]["max"] is not None and r["band"]["max"] <= 750
    ]
    if not outer:
        return None
    start_m = to_min(event["end"]) + SPILL_START_MIN
    best_idx: int | None = None
    best_val = -math.inf
    for i, t in enumerate(replay["times"]):
        if to_min(t) < start_m:
            continue
        avg = sum(r["values"][i] for r in outer) / len(outer)
        if avg > best_val:
            best_val = avg
            best_idx = i
    return best_idx


# 확산 반경: 확산 최대 시각에 끊김 없이 +10% 이상인 거리 띠의 바깥 경계(m)
def spread_radius(replay: dict[str, Any], cells: list[dict[str, Any]], bands: list[dict[str, Any]], event: dict[str, Any], threshold_pct: int = 10) -> dict[str, Any]:
    idx = peak_spill_index(replay, cells, bands, event)
    if idx is None:
        return {"radius": None, "atTime": None, "thresholdPct": threshold_pct}
    rows = sorted(band_series(replay, cells, bands), key=lambda r: r["band"]["min"])
    rad = 0
    for r in rows:
        if r["values"][idx] < threshold_pct or r["band"]["max"] is None:
            break
        rad = r["band"]["max"]
    return {"radius": rad, "atTime": replay["times"][idx], "thresholdPct": threshold_pct}


# 머문 시간: 종료 후 0~250m 증감이 +20% 아래로 처음 떨어질 때까지의 분
def dwell_minutes(replay: dict[str, Any], cells: list[dict[str, Any]], bands: list[dict[str, Any]], event: dict[str, Any], threshold_pct: int = 20) -> dict[str, Any] | None:
    rows = band_series(replay, cells, bands)
    inner = next((r for r in rows if r["band"]["min"] == 0), None)
    end_m = to_min(event["end"])
    after = [(to_min(t), i) for i, t in enumerate(replay["times"]) if to_min(t) >= end_m]
    if not inner or not after:
        return None
    for m, i in after:
        if inner["values"][i] < threshold_pct:
            return {"min": m - end_m, "censored": False}
    return {"min": after[-1][0] - end_m, "censored": True}


# 골목 하나의 종료 후 최대 증감(%)과 시각
def alley_peak(replay: dict[str, Any], cell_id: str, event: dict[str, Any]) -> dict[str, Any] | None:
    arr = replay["deltaPct"].get(cell_id)
    if not arr:
        return None
    end_m = to_min(event["end"])
    best_i = -1
    for i, t in enumerate(replay["times"]):
        if to_min(t) < end_m:
            continue
        if best_i < 0 or arr[i] > arr[best_i]:
            best_i = i
    if best_i < 0:
        return None
    return {"value": round(arr[best_i]), "time": replay["times"][best_i]}


# 골목 하나의 오늘 밤 예보 및 영업 연장 권장 계산
def alley_outlook(forecast: dict[str, Any], alley_id: str, usual_close: str | None = None) -> dict[str, Any] | None:
    entry = next((a for a in forecast["alleys"] if a["alleyId"] == alley_id), None)
    if not entry or not entry["series"]:
        return None
    series = sorted(entry["series"], key=lambda s: to_min(s["time"]))
    lifted = lambda s: s["p50"] > 0 and s["p50"] >= s["baseline"] * LIFT_RATIO
    rise = next((s for s in series if lifted(s)), None)
    peak = max(series, key=lambda s: s["p50"])
    close_str = usual_close or forecast["assumptions"]["usualClose"]
    close_m = to_min(close_str)

    contiguous: list[dict[str, Any]] = []
    for s in series:
        if to_min(s["time"]) < close_m:
            continue
        if not lifted(s):
            break
        contiguous.append(s)

    extra_passers = sum(s["p50"] for s in contiguous)
    extend_end = to_min(contiguous[-1]["time"]) + SLOT_MIN if contiguous else None
    conv = forecast["assumptions"]["conversion"]
    total_p50 = sum(s["p50"] for s in series)
    total_base = sum(s["baseline"] for s in series)
    vs_pct = round(((total_p50 - total_base) / total_base) * 100) if total_base > 0 else None

    return {
        "alleyId": alley_id,
        "usualClose": close_str,
        "riseFrom": rise["time"] if rise else None,
        "peakTime": peak["time"],
        "peakEnd": fmt_min(to_min(peak["time"]) + SLOT_MIN),
        "peakP50": peak["p50"],
        "peakP10": peak["p10"],
        "peakP90": peak["p90"],
        "extendUntil": fmt_min(extend_end) if extend_end is not None else None,
        "extendMin": (extend_end - close_m) if extend_end is not None else 0,
        "extraPassers": extra_passers,
        "extraCustomers": round(extra_passers * conv),
        "conversionPct": round(conv * 100),
        "totalP50": total_p50,
        "totalBaseline": total_base,
        "vsBaselinePct": vs_pct,
    }


# 역 혼잡 초과 구간 및 대안 우회 경로 계산
def station_detour(bundle: dict[str, Any]) -> dict[str, Any]:
    site = bundle["site"]["site"]
    forecast = bundle["forecast"]
    stations_by_id = {s["id"]: s for s in site["stations"]}
    venue = site["venue"]["lngLat"]

    def d2(p: list[float], q: list[float]) -> float:
        return (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2

    ranked = sorted(
        [(f, stations_by_id[f["stationId"]]) for f in forecast["stations"] if f["stationId"] in stations_by_id],
        key=lambda x: d2(venue, x[1]["lngLat"]),
    )
    if not ranked:
        return {"congested": False}
    st_f, st_info = ranked[0]
    over = [s for s in st_f["series"] if s["exits"] > st_f["threshold"]]
    if not over:
        return {"congested": False, "station": st_info}

    win_from, win_to = over[0]["time"], over[-1]["time"]
    peak_exits = max(s["exits"] for s in over)
    detour_alley = sorted(site["alleys"], key=lambda a: a["distanceM"])[0]

    alt_candidates = [
        s for f, s in ranked[1:]
        if all(
            x["exits"] <= f["threshold"]
            for x in f["series"]
            if to_min(win_from) <= to_min(x["time"]) <= to_min(win_to)
        )
    ]
    alt_station = min(alt_candidates, key=lambda s: d2(s["lngLat"], detour_alley["lngLat"])) if alt_candidates else None

    return {
        "congested": True,
        "station": st_info,
        "threshold": st_f["threshold"],
        "windowFrom": win_from,
        "windowTo": win_to,
        "peakExits": peak_exits,
        "detourAlley": detour_alley,
        "altStation": alt_station,
    }
