# 구일역(고척돔 최근접역)의 요일·방향·행선지별 마지막 열차 표를 만든다
# 입력: raw OA-101(역코드로 지하철 열차 시간표) 가장 최근 수집일 폴더
# 출력: 09_데이터/processed/alley__guil_last_trains__<수집일>.csv
# 실행: python3 10_구현/src/pipeline/guil_last_trains.py
import csv
import glob
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
RAW = ROOT / "09_데이터" / "raw" / "seoul_opendata" / "OA-101"
OUT_DIR = ROOT / "09_데이터" / "processed"
SERVICE = "SearchSTNTimeTableByIDService"
STATION_CD = "1813"  # 구일역
WEEK = {"1": "평일", "2": "토요일", "3": "휴일"}
INOUT = {"1": "상행(구로·서울역 방면)", "2": "하행(부평·인천 방면)"}


# "24:19:00"처럼 자정을 넘긴 표기와 "00:19:00" 표기를 모두 하루 시작 기준 분으로 바꾼다
def minutes(hms: str) -> int:
    h, m, _ = map(int, hms.split(":"))
    if h < 4:
        h += 24
    return h * 60 + m


# 시간표 원자료에서 행선지별 마지막 열차를 골라 CSV로 쓴다
def main() -> int:
    # 가장 최근 수집일 폴더의 구일역 시간표 파일을 모두 읽는다
    day_dir = sorted(p for p in RAW.iterdir() if p.is_dir())[-1]
    files = sorted(glob.glob(str(day_dir / f"timetable_{STATION_CD}_w*_d*_p*.json")))
    if not files:
        raise SystemExit(f"[ERROR] {day_dir}에 구일역 시간표가 없습니다")
    rows = [r for f in files for r in json.load(open(f, encoding="utf-8"))[SERVICE]["row"]]

    # 요일·방향·행선지마다 가장 늦은 출발 시각과 그 행선지 열차 수를 센다
    last: dict[tuple, dict] = {}
    for r in rows:
        key = (r["WEEK_TAG"], r["INOUT_TAG"], r["SUBWAYENAME"])
        cur = last.setdefault(key, {"row": r, "count": 0})
        cur["count"] += 1
        if minutes(r["LEFTTIME"]) > minutes(cur["row"]["LEFTTIME"]):
            cur["row"] = r

    # 요일 → 방향 → 늦은 출발 순으로 정렬해 한 줄씩 만든다
    out = []
    for (week, inout, dest), item in sorted(last.items(), key=lambda kv: (kv[0][0], kv[0][1], -minutes(kv[1]["row"]["LEFTTIME"]))):
        out.append({
            "역": "구일", "역코드": STATION_CD, "요일구분": WEEK[week], "방향": INOUT[inout], "행선지": dest,
            "마지막_출발": item["row"]["LEFTTIME"], "하루_열차수": item["count"], "수집일": day_dir.name,
        })

    # 엑셀에서 한글이 깨지지 않게 utf-8-sig로 쓴다
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    out_path = OUT_DIR / f"alley__guil_last_trains__{day_dir.name}.csv"
    with out_path.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(out[0].keys()))
        writer.writeheader()
        writer.writerows(out)
    print(f"[OK] {out_path.relative_to(ROOT)} ({len(out)}줄, 원자료 {len(rows)}행)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
