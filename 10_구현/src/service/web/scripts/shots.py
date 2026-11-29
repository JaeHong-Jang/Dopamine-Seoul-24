"""화면 캡처와 자동 검사: 콘솔 오류, 가로 스크롤, 작은 글자, 깨진 요청.

사용: python3 scripts/shots.py [기본 주소] [저장 폴더]
오프라인 테스트 환경에서는 ?offline=1 을 붙여 외부 지도 타일 요청 실패 없이 화면 레이아웃을 검증한다.
"""
import json
import sys
from datetime import date
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:5180"
ROOT = Path(__file__).resolve().parents[5]  # 프로젝트 루트
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "11_실험" / "artifacts" / "web_shots" / date.today().isoformat()
OUT.mkdir(parents=True, exist_ok=True)

# 찍을 화면: (파일 이름, 경로)
ROUTES = [
    ("01_대시보드_지도", "/"),
    ("02_대시보드_에이전트조직도", "/?tab=agents"),
    ("03_대시보드_상인코치", "/?tab=coach"),
    ("03b_대시보드_시민가이드", "/?tab=citizen"),
    ("04_대시보드_역혼잡우회", "/?tab=forecast"),
    ("05_대시보드_보상실험", "/?tab=whatif"),
    ("06_상인_모바일앱", "/m"),
    ("07_구청_리포트", "/r/ev-a"),
    ("08_데이터_검증", "/data"),
]
VIEWPORTS = [("1440", 1440, 900), ("1024", 1024, 768), ("390", 390, 844)]

# 화면에 보이는 글자 중 실제 표시 크기가 기준보다 작은 것을 센다 (SVG 글자는 확대 비율을 곱한다)
SMALL_TEXT_JS = """
(min) => {
  const out = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const n = walker.currentNode;
    if (!n.textContent.trim()) continue;
    const el = n.parentElement;
    if (!el || seen.has(el)) continue;
    seen.add(el);
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
    if (el.closest('.visually-hidden, .maplibregl-ctrl')) continue;
    let size = parseFloat(cs.fontSize);
    const svg = el.closest('svg');
    if (svg && svg.getScreenCTM()) size = size * svg.getScreenCTM().a;
    if (size < min - 0.01) out.push({ text: n.textContent.trim().slice(0, 30), size: Math.round(size * 10) / 10 });
  }
  return out;
}
"""


def with_query(path: str, extra: str) -> str:
    sep = "&" if "?" in path else "?"
    return f"{BASE}{path}{sep}{extra}"


def check_page(page, url, shot_path, min_font):
    """한 화면을 열어 캡처하고 검사 결과를 돌려준다."""
    errors, failed = [], []
    page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("requestfailed", lambda r: failed.append(r.url))
    page.goto(url, wait_until="networkidle")
    page.wait_for_timeout(1300)
    overflow = page.evaluate("document.documentElement.scrollWidth - window.innerWidth")
    small = page.evaluate(SMALL_TEXT_JS, min_font)
    page.screenshot(path=str(shot_path), full_page=True)
    return {"errors": errors, "failed": failed, "overflow_px": overflow, "small_text": small[:8], "small_count": len(small)}


def main():
    results = []
    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"])
        for vp_name, w, h in VIEWPORTS:
            ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=2 if w == 390 else 1)
            for name, path in ROUTES:
                page = ctx.new_page()
                r = check_page(page, with_query(path, "offline=1"), OUT / f"{name}_{vp_name}.png", 12)
                results.append({"route": path, "viewport": vp_name, "mode": "normal", **r})
                page.close()
            ctx.close()
        # 발표 모드: 1440px, 14px 미만 글자 0개가 목표
        ctx = browser.new_context(viewport={"width": 1440, "height": 900})
        for name, path in ROUTES:
            page = ctx.new_page()
            r = check_page(page, with_query(path, "offline=1&present=1"), OUT / f"{name}_1440_발표.png", 14)
            results.append({"route": path, "viewport": "1440", "mode": "present", **r})
            page.close()
        ctx.close()
        browser.close()

    (OUT / "checks.json").write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
    bad = [r for r in results if r["errors"] or r["failed"] or r["overflow_px"] > 0 or r["small_count"] > 0]
    for r in results:
        flag = "OK " if r not in bad else "NG "
        print(f"{flag} {r['viewport']:>4} {r['mode']:<7} {r['route']:<18} err={len(r['errors'])} fail={len(r['failed'])} "
              f"overflow={r['overflow_px']} small={r['small_count']}")
    print(f"\n저장: {OUT}\n문제 화면 {len(bad)} / {len(results)}")


if __name__ == "__main__":
    main()
