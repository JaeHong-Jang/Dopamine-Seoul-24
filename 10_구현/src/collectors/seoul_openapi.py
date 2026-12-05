# 서울 열린데이터광장 Open API 공통 호출: 페이지를 끝까지 받아 응답을 받은 그대로 돌려준다
from __future__ import annotations

import json
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

from seoul_collector import RAW_ROOT, load_env_key

KST = timezone(timedelta(hours=9))
PAGE_SIZE = 1000  # 열린데이터광장 한 번 호출의 최대 행 수


# 서비스 이름과 경로 인자로 한 페이지를 받는다
def fetch_page(key: str, service: str, start: int, end: int, *params: str) -> dict:
    path = "".join(urllib.parse.quote(str(p)) + "/" for p in params)
    url = f"http://openapi.seoul.go.kr:8088/{key}/json/{service}/{start}/{end}/{path}"
    with urllib.request.urlopen(url, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


# list_total_count를 보고 마지막 페이지까지 받는다. 오류 응답이면 바로 멈춘다
def fetch_all_pages(service: str, *params: str) -> list[dict]:
    key = load_env_key()
    if not key:
        raise SystemExit("[ERROR] SEOUL_OPENDATA_KEY 가 .env에 없습니다.")
    pages, start, total = [], 1, None
    # 첫 페이지에서 전체 행 수를 읽고 1000행씩 넘긴다
    while total is None or start <= total:
        page = fetch_page(key, service, start, start + PAGE_SIZE - 1, *params)
        body = page.get(service)
        if not body or body.get("RESULT", {}).get("CODE") != "INFO-000":
            raise RuntimeError(f"{service} {params} 응답 오류: {json.dumps(page, ensure_ascii=False)[:200]}")
        pages.append(page)
        total = int(body["list_total_count"])
        start += PAGE_SIZE
    return pages


# 원자료 규칙(raw/seoul_opendata/<ID>/<수집일>/)에 맞춰 응답을 그대로 저장한다. 오늘 이미 받은 파일은 덮어쓰지 않고 건너뛴다
def save_raw(dataset_id: str, filename: str, payload: dict) -> Path:
    out_dir = RAW_ROOT / dataset_id / datetime.now(KST).strftime("%Y-%m-%d")
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / filename
    try:
        with out_path.open("x", encoding="utf-8") as f:
            f.write(json.dumps(payload, ensure_ascii=False, indent=2))
        print(f"[OK] {dataset_id} -> {out_path.name}")
    except FileExistsError:
        print(f"[SKIP] {dataset_id} {out_path.name} 이미 있음(원자료는 덮어쓰지 않는다)")
    return out_path
