# Ollama 로컬 LLM 클라이언트: Windows 호스트(WSL 게이트웨이)·로컬호스트 자동 탐색, 모델 전환, 채팅 호출
from __future__ import annotations

import json
import os
import re
import time
import urllib.error
import urllib.request
from typing import Any

# 우선 선택할 한국어 친화 채팅 모델 순서
PREFERRED_MODELS = [
    "ax4-light:q4_K_M",
    "qwen2.5:7b",
    "qwen3:4b-instruct-2507-q4_K_M",
    "gemma2:9b",
]

EMBED_HINTS = ("embed", "bge-", "nomic-", "mxbai-", "rerank")

_CACHE_TTL_SEC = 12.0
_state: dict[str, Any] = {
    "checked_at": 0.0,
    "base_url": None,
    "models": [],
    "selected_model": None,
}


# WSL2 환경에서 Windows 호스트 게이트웨이 IP 추출 (/proc/net/route)
def _wsl_gateway_ip() -> str | None:
    try:
        with open("/proc/net/route", "r", encoding="utf-8") as f:
            for line in f.readlines()[1:]:
                cols = line.strip().split("\t")
                if len(cols) >= 3 and cols[1] == "00000000":
                    gw_hex = cols[2]
                    if len(gw_hex) == 8:
                        octets = [str(int(gw_hex[i : i + 2], 16)) for i in (6, 4, 2, 0)]
                        return ".".join(octets)
    except OSError:
        return None
    return None


# 탐색할 Ollama 후보 URL 목록
def _candidate_urls() -> list[str]:
    urls: list[str] = []
    env_url = os.getenv("OLLAMA_BASE_URL", "").strip().rstrip("/")
    if env_url:
        urls.append(env_url)
    for u in ("http://127.0.0.1:11434", "http://localhost:11434"):
        if u not in urls:
            urls.append(u)
    gw = _wsl_gateway_ip()
    if gw:
        gw_url = f"http://{gw}:11434"
        if gw_url not in urls:
            urls.append(gw_url)
    return urls


def _is_chat_model(name: str, capabilities: list[str] | None = None) -> bool:
    low = name.lower()
    if any(h in low for h in EMBED_HINTS):
        return False
    if capabilities is not None and "completion" not in capabilities:
        return False
    return True


def _fetch_tags(base_url: str, timeout: float = 1.2) -> list[str] | None:
    req = urllib.request.Request(f"{base_url}/api/tags", method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status != 200:
                return None
            data = json.loads(resp.read().decode("utf-8"))
            raw_models = data.get("models", [])
            names: list[str] = []
            for m in raw_models:
                name = str(m.get("name") or m.get("model") or "").strip()
                caps = m.get("capabilities")
                if name and _is_chat_model(name, caps if isinstance(caps, list) else None):
                    names.append(name)
            return names
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError):
        return None


# Ollama 서버와 사용 가능한 채팅 모델 목록을 자동 탐색한다.
def discover_ollama(force: bool = False) -> dict[str, Any]:
    if os.getenv("OLLAMA_DISABLED", "").strip() in ("1", "true", "yes"):
        return {"available": False, "baseUrl": None, "models": [], "model": None}

    now = time.monotonic()
    if not force and (now - _state["checked_at"]) < _CACHE_TTL_SEC:
        return _snapshot()

    found_url: str | None = None
    found_models: list[str] = []
    for url in _candidate_urls():
        models = _fetch_tags(url)
        if models is not None:
            found_url = url
            found_models = models
            break

    _state["checked_at"] = now
    _state["base_url"] = found_url
    _state["models"] = found_models

    # 기존 선택 모델이 목록에 없으면 기본 모델 자동 선택
    if _state["selected_model"] not in found_models:
        _state["selected_model"] = _pick_default_model(found_models)

    return _snapshot()


def _pick_default_model(models: list[str]) -> str | None:
    if not models:
        return None
    env_model = os.getenv("OLLAMA_MODEL", "").strip()
    if env_model and env_model in models:
        return env_model
    for pref in PREFERRED_MODELS:
        if pref in models:
            return pref
    return models[0]


def _snapshot() -> dict[str, Any]:
    avail = bool(_state["base_url"] and _state["models"])
    return {
        "available": avail,
        "baseUrl": _state["base_url"],
        "models": list(_state["models"]),
        "model": _state["selected_model"] if avail else None,
    }


# UI·API에서 활성 Ollama 모델을 런타임 전환한다.
def set_selected_model(model: str) -> dict[str, Any]:
    info = discover_ollama(force=True)
    if info["available"] and model in info["models"]:
        _state["selected_model"] = model
    return _snapshot()


# <think>...</think> 사고 태그 및 과도한 공백 제거
def _clean_response(text: str) -> str:
    cleaned = re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL).strip()
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)
    return cleaned


# Ollama /api/chat 호출 (실패 시 None 반환 -> 규칙 엔진 안전 폴백)
def ollama_chat(
    system_prompt: str,
    user_prompt: str,
    model: str | None = None,
    temperature: float = 0.2,
    num_predict: int = 220,
    timeout: float = 35.0,
) -> dict[str, Any] | None:
    info = discover_ollama()
    if not info["available"] or not info["baseUrl"]:
        return None

    chosen = model if (model and model in info["models"]) else info["model"]
    if not chosen:
        return None

    payload = {
        "model": chosen,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "stream": False,
        "think": False,
        "keep_alive": "15m",
        "options": {
            "temperature": temperature,
            "num_predict": num_predict,
        },
    }

    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        f"{info['baseUrl']}/api/chat",
        data=body,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status != 200:
                return None
            data = json.loads(resp.read().decode("utf-8"))
            msg = data.get("message", {})
            raw_text = str(msg.get("content", "")).strip()
            text = _clean_response(raw_text)
            if not text:
                return None
            return {
                "text": text,
                "model": chosen,
                "baseUrl": info["baseUrl"],
                "elapsedMs": round((time.perf_counter() - t0) * 1000, 1),
            }
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError):
        return None
