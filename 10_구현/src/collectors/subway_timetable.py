# 서울교통공사_역코드로 지하철 열차 시간표 검색(OA-101) 수집기: 고척돔 최근접역의 요일·방향별 시간표를 받는다
# 실행: python3 10_구현/src/collectors/subway_timetable.py
from seoul_openapi import fetch_all_pages, save_raw

DATASET_ID = "OA-101"
SERVICE = "SearchSTNTimeTableByIDService"
STATIONS = {"1813": "구일"}  # 역코드는 OA-15442(노선별 지하철역 정보)에서 확인
WEEK_TAGS = {"1": "평일", "2": "토요일", "3": "휴일"}
INOUT_TAGS = {"1": "상행", "2": "하행"}


# 역 × 요일 × 방향마다 시간표 전체를 받아 그대로 저장한다
def main() -> int:
    for code, name in STATIONS.items():
        for week, week_nm in WEEK_TAGS.items():
            for inout, inout_nm in INOUT_TAGS.items():
                print(f"{name} {week_nm} {inout_nm}")
                pages = fetch_all_pages(SERVICE, code, week, inout)
                for i, page in enumerate(pages, start=1):
                    save_raw(DATASET_ID, f"timetable_{code}_w{week}_d{inout}_p{i:02d}.json", page)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
