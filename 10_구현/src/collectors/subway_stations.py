# 서울교통공사_노선별 지하철역 정보(OA-15442) 수집기: 역 이름 → 역코드 조회표를 받는다
# 실행: python3 10_구현/src/collectors/subway_stations.py
from seoul_openapi import fetch_all_pages, save_raw

DATASET_ID = "OA-15442"
SERVICE = "SearchSTNBySubwayLineInfo"


# 전체 역 목록을 페이지별로 받은 그대로 저장한다
def main() -> int:
    pages = fetch_all_pages(SERVICE)
    for i, page in enumerate(pages, start=1):
        save_raw(DATASET_ID, f"stations_p{i:02d}.json", page)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
