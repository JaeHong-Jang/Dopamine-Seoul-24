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
    # 포카 삼각교환소 후보지. 같은 데이터셋 폴더라 파일 이름에 tag를 붙여 동대문과 구분한다
    {
        "dataset_id": "OA-21285",
        "name": "서울시 실시간 도시데이터 (고척돔)",
        "url_tpl": "http://openapi.seoul.go.kr:8088/{key}/json/citydata/1/5/" + urllib.parse.quote("고척돔"),
        "tag": "gocheok",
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


# 서비스마다 결과 코드 위치가 달라 알려진 자리(서비스 본문 RESULT.CODE, 최상위 RESULT, 최상위 RESULT.CODE)를 차례로 본다
def result_code(parsed: dict) -> str | None:
    body = next((v for v in parsed.values() if isinstance(v, dict) and "RESULT" in v), parsed)
    res = body.get("RESULT", body)
    return res.get("CODE") or res.get("RESULT.CODE") or body.get("RESULT.CODE")


# tag가 있는 대상은 같은 폴더의 다른 장소와 겹치지 않게 파일 이름 끝에 붙인다
def snapshot_name(target: dict, ts_str: str) -> str:
    tag = target.get("tag")
    return f"snapshot_{ts_str}_{tag}.json" if tag else f"snapshot_{ts_str}.json"


def collect_once(dry_run: bool = False, only: str | None = None) -> int:
    # --only가 있으면 그 데이터셋 ID의 대상만 받는다(반복 수집 루프용)
    targets = [t for t in TARGETS if only is None or t["dataset_id"] == only]
    now = datetime.now(KST)
    day_str = now.strftime("%Y-%m-%d")
    ts_str = now.strftime("%H%M%S")
    key = load_env_key()

    if dry_run:
        print(f"[DRY-RUN] 저장 기준 경로: {RAW_ROOT}")
        for t in targets:
            out_path = RAW_ROOT / t["dataset_id"] / day_str / snapshot_name(t, ts_str)
            print(f"  - {t['dataset_id']} ({t['name']}) -> {out_path}")
        return 0

    if not key:
        print("[ERROR] SEOUL_OPENDATA_KEY 가 설정되지 않았습니다. .env 파일이나 환경변수에 인증키를 넣어 주세요.", file=sys.stderr)
        return 1

    saved = 0
    for t in targets:
        url = t["url_tpl"].format(key=key)
        out_dir = RAW_ROOT / t["dataset_id"] / day_str
        out_dir.mkdir(parents=True, exist_ok=True)
        out_path = out_dir / snapshot_name(t, ts_str)
        try:
            with urllib.request.urlopen(url, timeout=10) as resp:
                raw_bytes = resp.read()
                parsed = json.loads(raw_bytes.decode("utf-8"))
                # 오류 응답(잘못된 장소명 등)은 원자료로 남기지 않는다
                code = result_code(parsed)
                if code != "INFO-000":
                    raise RuntimeError(f"결과 코드 {code}")
                out_path.write_text(json.dumps(parsed, ensure_ascii=False, indent=2), encoding="utf-8")
                print(f"[OK] {t['dataset_id']} 저장 완료 -> {out_path} ({len(raw_bytes):,} bytes)")
                saved += 1
        except Exception as exc:  # noqa: BLE001
            print(f"[FAIL] {t['dataset_id']} 수집 실패: {exc}", file=sys.stderr)

    print(f"수집 완료: {saved}/{len(targets)}건 ({now.strftime('%Y-%m-%d %H:%M:%S KST')})")
    return 0 if saved == len(targets) else 2


def main() -> int:
    parser = argparse.ArgumentParser(description="서울시 열린데이터광장 상시 수집기")
    parser.add_argument("--dry-run", action="store_true", help="실제 호출 없이 저장 경로와 대상만 확인")
    parser.add_argument("--only", help="이 데이터셋 ID(예: OA-21285)만 수집")
    args = parser.parse_args()
    return collect_once(dry_run=args.dry_run, only=args.only)


if __name__ == "__main__":
    raise SystemExit(main())
