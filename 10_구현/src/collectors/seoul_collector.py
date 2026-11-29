# 서울시 열린데이터광장 상시 수집 스크립트 (harness.yaml 규칙 준수: 09_데이터/raw/seoul_opendata/<ID>/<날짜>/ 저장)
# 실행 예시:
#   SEOUL_OPENDATA_KEY=<인증키> python3 10_구현/src/collectors/seoul_collector.py
#   python3 10_구현/src/collectors/seoul_collector.py --dry-run
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

KST = timezone(timedelta(hours=9))
ROOT = Path(__file__).resolve().parents[3]
RAW_ROOT = ROOT / "09_데이터" / "raw" / "seoul_opendata"

# 동대문(DDP) 시범지 기준 상시 수집 대상 Open API
TARGETS = [
    {
        "dataset_id": "OA-21285",
        "name": "서울시 실시간 도시데이터 (동대문 관광특구)",
        "url_tpl": "http://openapi.seoul.go.kr:8088/{key}/json/citydata/1/5/" + urllib.parse.quote("동대문 관광특구"),
    },
    {
        "dataset_id": "OA-15486",
        "name": "서울시 문화행사 정보",
        "url_tpl": "http://openapi.seoul.go.kr:8088/{key}/json/culturalEventInfo/1/50/",
    },
    {
        "dataset_id": "OA-15493",
        "name": "서울시 공공자전거 실시간 대여정보 (따릉이)",
        "url_tpl": "http://openapi.seoul.go.kr:8088/{key}/json/bikeList/1/1000/",
    },
]


def load_env_key() -> str:
    env_key = (os.getenv("SEOUL_OPENDATA_KEY") or os.getenv("SEOUL_OPEN_API_KEY") or "").strip()
    if env_key:
        return env_key
    env_file = ROOT / ".env"
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line.startswith("SEOUL_OPENDATA_KEY="):
                return line.split("=", 1)[1].strip().strip('"').strip("'")
    return ""


def collect_once(dry_run: bool = False) -> int:
    now = datetime.now(KST)
    day_str = now.strftime("%Y-%m-%d")
    ts_str = now.strftime("%H%M%S")
    key = load_env_key()

    if dry_run:
        print(f"[DRY-RUN] 저장 기준 경로: {RAW_ROOT}")
        for t in TARGETS:
            out_path = RAW_ROOT / t["dataset_id"] / day_str / f"snapshot_{ts_str}.json"
            print(f"  - {t['dataset_id']} ({t['name']}) -> {out_path}")
        return 0

    if not key:
        print("[ERROR] SEOUL_OPENDATA_KEY 가 설정되지 않았습니다. .env 파일이나 환경변수에 인증키를 넣어 주세요.", file=sys.stderr)
        return 1

    saved = 0
    for t in TARGETS:
        url = t["url_tpl"].format(key=key)
        out_dir = RAW_ROOT / t["dataset_id"] / day_str
        out_dir.mkdir(parents=True, exist_ok=True)
        out_path = out_dir / f"snapshot_{ts_str}.json"
        try:
            with urllib.request.urlopen(url, timeout=10) as resp:
                raw_bytes = resp.read()
                parsed = json.loads(raw_bytes.decode("utf-8"))
                out_path.write_text(json.dumps(parsed, ensure_ascii=False, indent=2), encoding="utf-8")
                print(f"[OK] {t['dataset_id']} 저장 완료 -> {out_path} ({len(raw_bytes):,} bytes)")
                saved += 1
        except Exception as exc:  # noqa: BLE001
            print(f"[FAIL] {t['dataset_id']} 수집 실패: {exc}", file=sys.stderr)

    print(f"수집 완료: {saved}/{len(TARGETS)}건 ({now.strftime('%Y-%m-%d %H:%M:%S KST')})")
    return 0 if saved == len(TARGETS) else 2


def main() -> int:
    parser = argparse.ArgumentParser(description="서울시 열린데이터광장 상시 수집기")
    parser.add_argument("--dry-run", action="store_true", help="실제 호출 없이 저장 경로와 대상만 확인")
    args = parser.parse_args()
    return collect_once(dry_run=args.dry_run)


if __name__ == "__main__":
    raise SystemExit(main())
