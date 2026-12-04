"""Overpass에서 시범지 보행 가능 도로/보도를 받아 교차점에서 쪼개 그래프 JSON으로 저장.

출력: 10_구현/src/service/web/public/geo/walk_graph.json
    { "nodes": {"<id>": [lng, lat]}, "edges": [["<a>","<b>", 길이m, [[lng,lat],...]]] }
    - OSM node id가 아니라 반올림한 좌표 문자열을 노드 id로 쓴다 (Overpass out geom이 node id를 빼기 때문).
    - 양방향이지만 각 간선을 한 번씩만 넣는다 (클라이언트에서 양방향으로 쓴다).

실행: python3 10_구현/scripts/build_walk_graph.py
"""
import json
import math
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

# 시범지(DDP·동대문) 바운딩박스
BBOX = (37.5557, 127.0018, 37.5773, 127.0217)  # south, west, north, east

# 걷기 가능한 OSM 도로 종류. 고속도로(motorway*)는 제외
WALK_HWY = [
    "footway", "path", "pedestrian", "steps", "track",
    "residential", "living_street", "service", "unclassified",
    "tertiary", "tertiary_link", "secondary", "secondary_link",
    "primary", "primary_link",
]

# 보행 금지 태그 걸러내기
EXCLUDE = {"access=no", "access=private", "foot=no"}

ROOT = Path(__file__).resolve().parents[1].parent
OUT = ROOT / "10_구현" / "src" / "service" / "web" / "public" / "geo" / "walk_graph.json"
RAW = ROOT / "09_데이터" / "raw" / "osm" / "ddp_walk.json"

# 좌표를 7자리로 반올림(≈1cm) 해서 같은 자리면 같은 노드로 본다
COORD_DECIMALS = 7


def node_id(lng: float, lat: float) -> str:
    return f"{round(lng, COORD_DECIMALS)},{round(lat, COORD_DECIMALS)}"


def overpass_query() -> str:
    """시범지 안의 보행 가능 way를 geometry 포함해 끌어온다."""
    hwy_regex = "|".join(WALK_HWY)
    s, w, n, e = BBOX
    return f"""[out:json][timeout:60];
(
  way["highway"~"^({hwy_regex})$"]({s},{w},{n},{e});
);
out geom tags;
"""


def fetch_overpass(query: str) -> dict:
    """Overpass API를 호출해 JSON을 돌려준다. 실패하면 2회 재시도."""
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


def excluded(tags: dict) -> bool:
    for key, val in (tags or {}).items():
        if f"{key}={val}" in EXCLUDE:
            return True
    return False


def build_graph(ways: list[dict]) -> dict:
    """way 리스트를 교차점에서 쪼개 그래프로 만든다.

    먼저 좌표 기반 id별로 몇 개의 way에 쓰였는지 세고, 2회 이상이면 교차점이다.
    각 way를 교차점·끝점에서 끊어 "간선 하나 = 노드 두 개 사이 선"으로 만든다.
    """
    use_count: dict[str, int] = {}
    for way in ways:
        for p in way["geometry"]:
            nid = node_id(p["lon"], p["lat"])
            use_count[nid] = use_count.get(nid, 0) + 1
    is_graph_node = {nid: (cnt >= 2) for nid, cnt in use_count.items()}

    nodes: dict[str, list[float]] = {}
    edges: list[list] = []

    for way in ways:
        geom = way["geometry"]
        if len(geom) < 2:
            continue
        ids = [node_id(p["lon"], p["lat"]) for p in geom]
        # 끝점은 무조건 그래프 노드
        is_graph_node[ids[0]] = True
        is_graph_node[ids[-1]] = True

        start_idx = 0
        for i in range(1, len(ids)):
            if is_graph_node[ids[i]]:
                a_id = ids[start_idx]
                b_id = ids[i]
                if a_id == b_id:
                    start_idx = i
                    continue
                coords = [[geom[j]["lon"], geom[j]["lat"]] for j in range(start_idx, i + 1)]
                length = sum(
                    haversine_m((coords[j][0], coords[j][1]), (coords[j + 1][0], coords[j + 1][1]))
                    for j in range(len(coords) - 1)
                )
                if length < 0.5:  # 0.5m 미만 간선은 버린다 (좌표 반올림으로 생긴 틈)
                    start_idx = i
                    continue
                nodes[a_id] = [geom[start_idx]["lon"], geom[start_idx]["lat"]]
                nodes[b_id] = [geom[i]["lon"], geom[i]["lat"]]
                edges.append([a_id, b_id, round(length, 1), coords])
                start_idx = i

    return {"nodes": nodes, "edges": edges}


def main() -> None:
    print("Overpass 호출 (보행)…")
    RAW.parent.mkdir(parents=True, exist_ok=True)
    data = fetch_overpass(overpass_query())
    RAW.write_text(json.dumps(data, ensure_ascii=False))
    print(f"raw 저장: {RAW} ({RAW.stat().st_size // 1024} KB)")

    ways = [el for el in data.get("elements", []) if el["type"] == "way" and not excluded(el.get("tags", {}))]
    print(f"way {len(ways)}개")
    graph = build_graph(ways)
    graph["meta"] = {
        "bbox": list(BBOX),
        "source": "OpenStreetMap contributors (ODbL)",
        "built": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "highway_types": WALK_HWY,
    }
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(graph, ensure_ascii=False, separators=(",", ":")))
    print(f"graph 저장: {OUT} — 노드 {len(graph['nodes'])}, 간선 {len(graph['edges'])} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
