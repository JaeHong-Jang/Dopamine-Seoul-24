"""Overpass에서 시범지 안의 지하철 노선·역을 받아 그래프 JSON으로 저장.

출력: 10_구현/src/service/web/public/geo/subway_graph.json
    {
      "stations": [{"id": "ko:동대문역사문화공원역", "name": "...", "lngLat": [lng,lat], "lines": ["2","4","5"]}],
      "lines": [{"ref": "2", "color": "#...", "segments": [[[lng,lat], ...]]}],
      "edges": [["ko:역A", "ko:역B", "2", [[lng,lat], ...], 길이m]]
    }

역↔역 간선은 같은 호선(ref) 안에서 way geometry를 역 위치로 자르면서 만든다. 승차·하차 소요 시간을 60초 더해 Dijkstra 가중치로 쓴다.

실행: python3 10_구현/scripts/build_subway_graph.py
"""
import json
import math
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

BBOX = (37.5557, 127.0018, 37.5773, 127.0217)

ROOT = Path(__file__).resolve().parents[1].parent
OUT = ROOT / "10_구현" / "src" / "service" / "web" / "public" / "geo" / "subway_graph.json"
RAW = ROOT / "09_데이터" / "raw" / "osm" / "ddp_subway.json"

# 서울 지하철 호선 색 (운영사 안내색에 가깝게; 공식 자료와 다를 수 있다)
LINE_COLOR = {
    "1": "#0052A4", "2": "#00A84D", "3": "#EF7C1C", "4": "#00A5DE",
    "5": "#996CAC", "6": "#CD7C2F", "7": "#747F00", "8": "#E6186C", "9": "#BDB092",
}


def overpass_query() -> str:
    """시범지 안의 지하철 way와 그 way가 속한 relation(=노선)을 함께 가져온다."""
    s, w, n, e = BBOX
    return f"""[out:json][timeout:60];
(
  way["railway"="subway"]({s},{w},{n},{e});
  node["railway"="station"]["station"="subway"]({s},{w},{n},{e});
  node["public_transport"="station"]["subway"="yes"]({s},{w},{n},{e});
);
(._; >;);
out body;
"""


def fetch(query: str) -> dict:
    url = "https://overpass-api.de/api/interpreter"
    for attempt in range(3):
        try:
            req = urllib.request.Request(
                url,
                data=urllib.parse.urlencode({"data": query}).encode(),
                headers={"User-Agent": "dopamine-seoul-24/0.1 (hackathon prototype)"},
            )
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.loads(r.read())
        except Exception as exc:
            print(f"overpass 재시도 {attempt + 1}/3: {exc}", file=sys.stderr)
            time.sleep(5 * (attempt + 1))
    raise RuntimeError("Overpass 호출 실패")


def haversine_m(a: tuple[float, float], b: tuple[float, float]) -> float:
    R = 6371000
    lng1, lat1 = a
    lng2, lat2 = b
    rlat1, rlat2 = math.radians(lat1), math.radians(lat2)
    dlat = math.radians(lat2 - lat1)
    dlng = math.radians(lng2 - lng1)
    h = math.sin(dlat / 2) ** 2 + math.cos(rlat1) * math.cos(rlat2) * math.sin(dlng / 2) ** 2
    return 2 * R * math.asin(math.sqrt(h))


def split_way_at_stations(way_coords: list[list[float]], stations: list[dict]) -> list[tuple[dict, dict, list[list[float]], float]]:
    """way 위에 있는 역들을 찾아 역↔역 구간으로 쪼갠다.

    각 역을 way의 가장 가까운 점에 투영하고, 순서대로 정렬해 이웃한 두 역 사이 좌표를 돌려준다.
    역에서 15m 이상 떨어진 way는 그 역을 거치지 않는다고 보고 넘긴다.
    """
    hits: list[tuple[float, dict, int]] = []  # (way 진행 거리, 역, 가장 가까운 점 인덱스)
    cumulative = [0.0]
    for i in range(1, len(way_coords)):
        cumulative.append(cumulative[-1] + haversine_m(tuple(way_coords[i - 1]), tuple(way_coords[i])))
    for st in stations:
        best_i = -1
        best_d = 1e9
        for i, c in enumerate(way_coords):
            d = haversine_m((c[0], c[1]), tuple(st["lngLat"]))
            if d < best_d:
                best_d = d
                best_i = i
        if best_d <= 60:  # way 위 60m 안이면 이 way가 지나는 역으로 본다
            hits.append((cumulative[best_i], st, best_i))

    if len(hits) < 2:
        return []
    hits.sort(key=lambda x: x[0])
    segments: list[tuple[dict, dict, list[list[float]], float]] = []
    for k in range(len(hits) - 1):
        _, a_st, a_i = hits[k]
        _, b_st, b_i = hits[k + 1]
        lo, hi = sorted((a_i, b_i))
        coords = way_coords[lo:hi + 1]
        if len(coords) < 2:
            continue
        length = sum(
            haversine_m((coords[j][0], coords[j][1]), (coords[j + 1][0], coords[j + 1][1]))
            for j in range(len(coords) - 1)
        )
        segments.append((a_st, b_st, coords, length))
    return segments


def main() -> None:
    print("Overpass 호출 (지하철)…")
    RAW.parent.mkdir(parents=True, exist_ok=True)
    data = fetch(overpass_query())
    RAW.write_text(json.dumps(data, ensure_ascii=False))
    print(f"raw 저장: {RAW} ({RAW.stat().st_size // 1024} KB)")

    nodes_by_id = {el["id"]: el for el in data["elements"] if el["type"] == "node"}
    stations = []
    for el in data["elements"]:
        if el["type"] != "node":
            continue
        tags = el.get("tags", {})
        name = tags.get("name:ko") or tags.get("name")
        if not name:
            continue
        if tags.get("railway") == "station" or tags.get("subway") == "yes":
            stations.append({
                "id": f"ko:{name}",
                "name": name,
                "lngLat": [el["lon"], el["lat"]],
                "lines": [],
            })
    # 이름이 같은 역은 하나로 묶는다 (환승역)
    merged: dict[str, dict] = {}
    for st in stations:
        cur = merged.get(st["name"])
        if cur:
            cur["lngLat"] = [(cur["lngLat"][0] + st["lngLat"][0]) / 2, (cur["lngLat"][1] + st["lngLat"][1]) / 2]
        else:
            merged[st["name"]] = st
    station_list = list(merged.values())

    edges: list[list] = []
    lines_meta: dict[str, dict] = {}
    for el in data["elements"]:
        if el["type"] != "way" or el.get("tags", {}).get("railway") != "subway":
            continue
        tags = el.get("tags", {})
        ref = tags.get("ref") or tags.get("line") or tags.get("name") or "?"
        # 역·노드를 좌표로 변환
        coords = [[nodes_by_id[nid]["lon"], nodes_by_id[nid]["lat"]] for nid in el["nodes"] if nid in nodes_by_id]
        if len(coords) < 2:
            continue
        for a_st, b_st, seg_coords, length in split_way_at_stations(coords, station_list):
            edges.append([a_st["id"], b_st["id"], ref, seg_coords, round(length, 1)])
            for st in (a_st, b_st):
                if ref not in st["lines"]:
                    st["lines"].append(ref)
            lines_meta.setdefault(ref, {"ref": ref, "color": LINE_COLOR.get(str(ref), "#8e968f")})

    out = {
        "stations": station_list,
        "lines": list(lines_meta.values()),
        "edges": edges,
        "meta": {
            "bbox": list(BBOX),
            "source": "OpenStreetMap contributors (ODbL)",
            "built": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
            "note": "역↔역 간선은 way 위 60m 안의 역만 연결. 호선 geometry는 bbox에 잘려 있다",
        },
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    print(f"subway 저장: {OUT} — 역 {len(station_list)}, 노선 {len(lines_meta)}, 간선 {len(edges)}")


if __name__ == "__main__":
    main()
