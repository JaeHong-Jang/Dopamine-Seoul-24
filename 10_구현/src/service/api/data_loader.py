# 백엔드 데이터 로더: 웹과 같은 정적 JSON 묶음(실측 교체 시 동일 스키마)을 읽는다.
from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

DATA_DIR = Path(__file__).resolve().parents[1] / "web" / "src" / "data" / "json"


# JSON 파일 하나를 UTF-8로 읽는다.
def _load(name: str) -> dict[str, Any]:
    path = DATA_DIR / name
    return json.loads(path.read_text(encoding="utf-8"))


# 서비스가 쓰는 6개 데이터 파일을 한 번에 불러와 캐시한다.
@lru_cache(maxsize=1)
def load_bundle() -> dict[str, Any]:
    return {
        "site": _load("site.json"),
        "events": _load("events.json"),
        "replays": _load("replays.json"),
        "forecast": _load("forecast.json"),
        "backtest": _load("backtest.json"),
        "collection": _load("collection.json"),
    }
