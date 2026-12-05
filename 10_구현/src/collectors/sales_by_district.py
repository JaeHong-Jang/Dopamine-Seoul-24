# 서울시 상권분석서비스 추정매출-상권(OA-15572) 수집기: 한 분기의 서울 전체 상권 추정매출을 받는다
# 상권 코드로는 서버에서 걸러지지 않아 분기 전체를 받고, 고척돔 주변 상권은 나중에 pipeline에서 고른다
# 실행: python3 10_구현/src/collectors/sales_by_district.py [분기코드, 기본 20262]
import sys

from seoul_openapi import fetch_all_pages, save_raw

DATASET_ID = "OA-15572"
SERVICE = "VwsmTrdarSelngQq"
DEFAULT_QUARTER = "20262"  # 2026-12-05 확인 기준 가장 최근 분기(20263은 아직 없음)


# 분기 하나를 페이지별로 받은 그대로 저장한다
def main() -> int:
    quarter = sys.argv[1] if len(sys.argv) > 1 else DEFAULT_QUARTER
    pages = fetch_all_pages(SERVICE, quarter)
    for i, page in enumerate(pages, start=1):
        save_raw(DATASET_ID, f"sales_{quarter}_p{i:02d}.json", page)
    total = sum(len(p[SERVICE].get("row", [])) for p in pages)
    print(f"{DATASET_ID} {quarter}: {len(pages)}페이지 {total}행")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
