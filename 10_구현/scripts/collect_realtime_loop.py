# 실시간 도시데이터(OA-21285: 동대문 관광특구·고척돔)를 일정 간격으로 계속 받아 기준선을 쌓는다
# 실행: nohup python3 10_구현/scripts/collect_realtime_loop.py >> 11_실험/artifacts/collect_realtime_loop.log 2>&1 &
# 멈추기: kill $(cat 11_실험/artifacts/collect_realtime_loop.pid)
import argparse
import os
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
COLLECTOR = ROOT / "10_구현" / "src" / "collectors" / "seoul_collector.py"
PID_FILE = ROOT / "11_실험" / "artifacts" / "collect_realtime_loop.pid"


# 수집기를 별도 프로세스로 한 번 돌린다. 실패하거나 2분 넘게 멈춰도 루프는 계속 간다
def run_once() -> int:
    try:
        result = subprocess.run([sys.executable, str(COLLECTOR), "--only", "OA-21285"], check=False, timeout=120)
    except subprocess.TimeoutExpired:
        return -1
    return result.returncode


# 간격(초)마다 수집하고, 수집에 걸린 시간만큼 대기를 줄인다
def main() -> int:
    parser = argparse.ArgumentParser(description="실시간 도시데이터 반복 수집")
    parser.add_argument("--interval", type=int, default=600, help="수집 간격(초), 기본 600")
    args = parser.parse_args()

    # 멈출 때 쓸 수 있게 프로세스 번호를 남긴다
    PID_FILE.parent.mkdir(parents=True, exist_ok=True)
    PID_FILE.write_text(str(os.getpid()))
    print(f"[{datetime.now():%Y-%m-%d %H:%M:%S}] 반복 수집 시작: {args.interval}초 간격, pid {os.getpid()}", flush=True)

    while True:
        started = time.monotonic()
        code = run_once()
        if code != 0:
            print(f"[{datetime.now():%Y-%m-%d %H:%M:%S}] 수집 종료 코드 {code}", flush=True)
        sys.stdout.flush()
        time.sleep(max(0, args.interval - (time.monotonic() - started)))


if __name__ == "__main__":
    raise SystemExit(main())
