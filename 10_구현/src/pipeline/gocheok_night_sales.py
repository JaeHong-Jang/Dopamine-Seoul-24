# 고척돔 반경 안 상권과 서울 전체의 밤(21~24시) 추정매출 비중 표를 만든다
# 입력: raw OA-15560(상권 영역), OA-15572(추정매출-상권) 가장 최근 수집일 폴더
# 출력: 09_데이터/processed/alley__gocheok_night_sales__<분기>.csv
# 실행: python3 10_구현/src/pipeline/gocheok_night_sales.py [분기코드, 기본은 원자료에 있는 가장 최근 분기]
import csv
import glob
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
RAW = ROOT / "09_데이터" / "raw" / "seoul_opendata"
OUT_DIR = ROOT / "09_데이터" / "processed"

# 고척스카이돔 좌표(WGS84). 서울시 문화행사 정보(OA-15486)의 고척스카이돔 행사 좌표, 2026-12-05 조회
DOME_LAT, DOME_LON = 37.4982125677913, 126.867088741096
RADIUS_M = 1000
CAFE = "커피-음료"


# WGS84 경위도를 EPSG:5181(중부원점 TM, GRS80, 원점 38N 127E, 가산 200000/500000)로 바꾼다 (Snyder 횡메르카토르 정방향 공식)
def to_epsg5181(lat: float, lon: float) -> tuple[float, float]:
    a, f = 6378137.0, 1 / 298.257222101
    e2 = f * (2 - f)
    ep2 = e2 / (1 - e2)
    phi, lam, phi0, lam0 = map(math.radians, (lat, lon, 38.0, 127.0))

    # 자오선 호 길이
    def meridian(p: float) -> float:
        return a * ((1 - e2 / 4 - 3 * e2**2 / 64 - 5 * e2**3 / 256) * p
                    - (3 * e2 / 8 + 3 * e2**2 / 32 + 45 * e2**3 / 1024) * math.sin(2 * p)
                    + (15 * e2**2 / 256 + 45 * e2**3 / 1024) * math.sin(4 * p)
                    - (35 * e2**3 / 3072) * math.sin(6 * p))

    # 횡메르카토르 급수로 동·북 좌표를 구하고 가산값을 더한다
    n = a / math.sqrt(1 - e2 * math.sin(phi) ** 2)
    t = math.tan(phi) ** 2
    c = ep2 * math.cos(phi) ** 2
    aa = (lam - lam0) * math.cos(phi)
    x = 200000 + n * (aa + (1 - t + c) * aa**3 / 6 + (5 - 18 * t + t**2 + 72 * c - 58 * ep2) * aa**5 / 120)
    y = 500000 + (meridian(phi) - meridian(phi0) + n * math.tan(phi) * (
        aa**2 / 2 + (5 - t + 9 * c + 4 * c**2) * aa**4 / 24 + (61 - 58 * t + t**2 + 600 * c - 330 * ep2) * aa**6 / 720))
    return x, y


# 데이터셋 폴더에서 가장 최근 수집일 폴더의 파일들을 읽어 행을 모은다
def load_rows(dataset_id: str, pattern: str, service: str) -> tuple[list[dict], str]:
    day_dirs = sorted(p for p in (RAW / dataset_id).iterdir() if p.is_dir())
    files = sorted(glob.glob(str(day_dirs[-1] / pattern)))
    if not files:
        raise SystemExit(f"[ERROR] {dataset_id}/{day_dirs[-1].name}에 {pattern} 파일이 없습니다")
    rows = [r for f in files for r in json.load(open(f, encoding="utf-8"))[service]["row"]]
    return rows, day_dirs[-1].name


# 행 묶음의 전체·21~24시 매출 합과 비중(%)을 돌려준다
def night_share(rows: list[dict]) -> tuple[float, float, float | None]:
    total = sum(r["THSMON_SELNG_AMT"] for r in rows)
    night = sum(r["TMZON_21_24_SELNG_AMT"] for r in rows)
    return total, night, (round(night / total * 100, 1) if total else None)


# 표 한 줄: 전체 업종과 커피-음료 업종을 나란히 둔다
def table_row(scope: str, code: str, name: str, kind: str, dist: str, rows: list[dict], quarter: str) -> dict:
    total, night, share = night_share(rows)
    cafe_rows = [r for r in rows if r["SVC_INDUTY_CD_NM"] == CAFE]
    c_total, c_night, c_share = night_share(cafe_rows)
    return {
        "범위": scope, "상권코드": code, "상권명": name, "상권유형": kind, "고척돔까지_m": dist,
        "매출행수_상권x업종": len(rows),
        "추정매출_전체": round(total), "추정매출_21_24시": round(night), "21_24시_비중_pct": share,
        "커피음료_있음": "예" if cafe_rows else "아니오",
        "커피음료_매출": round(c_total), "커피음료_21_24시": round(c_night), "커피음료_21_24시_비중_pct": c_share,
        "분기": quarter,
    }


# 원자료를 읽어 반경 안 상권 표를 만들고 CSV로 쓴다
def main() -> int:
    # 원자료 읽기: 분기는 인자로 받거나, 추정매출 최근 수집일 폴더에 있는 가장 최근 분기
    areas, area_day = load_rows("OA-15560", "trade_areas_p*.json", "TbgisTrdarRelm")
    quarter = sys.argv[1] if len(sys.argv) > 1 else None
    if quarter is None:
        latest_dir = sorted(p for p in (RAW / "OA-15572").iterdir() if p.is_dir())[-1]
        quarter = sorted({Path(f).name.split("_")[1] for f in glob.glob(str(latest_dir / "sales_*_p*.json"))})[-1]
    sales, sales_day = load_rows("OA-15572", f"sales_{quarter}_p*.json", "VwsmTrdarSelngQq")

    # 고척돔에서 상권 중심점까지 직선거리로 반경 안 상권을 고른다
    dx, dy = to_epsg5181(DOME_LAT, DOME_LON)
    near = []
    for a in areas:
        dist = math.hypot(float(a["XCNTS_VALUE"]) - dx, float(a["YDNTS_VALUE"]) - dy)
        if dist <= RADIUS_M:
            near.append((dist, a))
    near.sort(key=lambda item: item[0])

    # 서울 전체 기준선 한 줄 + 반경 안 상권마다 한 줄 (매출 행이 없는 상권도 0행으로 남긴다)
    by_area = defaultdict(list)
    for r in sales:
        by_area[r["TRDAR_CD"]].append(r)
    out = [table_row("서울 전체", "", "서울 전체 상권 합계", "", "", sales, quarter)]
    for dist, a in near:
        out.append(table_row(f"고척돔 {RADIUS_M}m 안", a["TRDAR_CD"], a["TRDAR_CD_NM"], a["TRDAR_SE_CD_NM"],
                             str(round(dist)), by_area.get(a["TRDAR_CD"], []), quarter))
    near_rows = [r for _, a in near for r in by_area.get(a["TRDAR_CD"], [])]
    out.append(table_row(f"고척돔 {RADIUS_M}m 안", "", f"반경 {RADIUS_M}m 상권 합계", "", "", near_rows, quarter))

    # 엑셀에서 한글이 깨지지 않게 utf-8-sig로 쓴다
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OUT_DIR / f"alley__gocheok_night_sales__{quarter}.csv"
    with out_path.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(out[0].keys()))
        writer.writeheader()
        writer.writerows(out)
    print(f"[OK] {out_path.relative_to(ROOT)} ({len(out)}줄, 상권 영역 {area_day}, 추정매출 {sales_day} 수집분)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
