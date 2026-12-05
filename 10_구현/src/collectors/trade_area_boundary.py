# 서울시 상권분석서비스 영역-상권(OA-15560) 수집기: 상권 코드·이름·중심좌표(EPSG:5181) 전체를 받는다
# 실행: python3 10_구현/src/collectors/trade_area_boundary.py
from seoul_openapi import fetch_all_pages, save_raw

DATASET_ID = "OA-15560"
SERVICE = "TbgisTrdarRelm"


# 서울 전체 상권 영역을 페이지별로 받은 그대로 저장한다
def main() -> int:
    pages = fetch_all_pages(SERVICE)
    for i, page in enumerate(pages, start=1):
        save_raw(DATASET_ID, f"trade_areas_p{i:02d}.json", page)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
