// 통합 워크스페이스 셸: 좌측 고정 Apple/Linear 사이드바 + 상단 컨텍스트 바 + 메인 캔버스 (모바일에서는 상단 바 + 서랍)
import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router';
import { backtestChange, collectionFile, datasets, eventsFile, isSample, site } from '../data';
import { checkBackendHealth, formatBackendBadge, OFFLINE_BACKEND, selectOllamaModel, type BackendStatus } from '../lib/agentApi';
import { nf, signedPct } from '../lib/format';
import { SERVICE_NAME } from './brand';
import { DemoBar } from './DemoBar';
import { isPresent } from './present';
import { SourceStrip } from './SourceStrip';
import './shell.css';

const firstEvent = eventsFile.past[0]?.id ?? 'ev-a';

interface NavItem {
  to: string;
  label: string;
  badge?: string;
  end?: boolean;
  icon: ReactNode;
}

// 깔끔한 선형 아이콘 (SF Symbols / Lucide 감성, 외부 의존성 없음)
const Ic = {
  map: (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M3 5.5 7.5 3.5 12.5 5.5 17 3.5v11l-4.5 2-5-2L3 16.5v-11Z" strokeLinejoin="round" />
      <path d="M7.5 3.5v11M12.5 5.5v11" />
    </svg>
  ),
  agents: (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <rect x="7" y="2.5" width="6" height="4" rx="1.2" />
      <rect x="2.5" y="13.5" width="5.5" height="4" rx="1.2" />
      <rect x="12" y="13.5" width="5.5" height="4" rx="1.2" />
      <path d="M10 6.5v3.5M5.25 13.5V10h9.5v3.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  coach: (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h7A2.5 2.5 0 0 1 16 5.5v5A2.5 2.5 0 0 1 13.5 13H9l-3.5 3v-3H6.5A2.5 2.5 0 0 1 4 10.5v-5Z" strokeLinejoin="round" />
    </svg>
  ),
  forecast: (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M3 15.5h14M5 12l3.5-4 3 2.5L15.5 5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  ),
  whatif: (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M4 6h12M4 10h12M4 14h12" strokeLinecap="round" />
      <circle cx="8" cy="6" r="1.8" fill="currentColor" />
      <circle cx="13" cy="10" r="1.8" fill="currentColor" />
      <circle cx="9.5" cy="14" r="1.8" fill="currentColor" />
    </svg>
  ),
  citizen: (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M10 2.8a5.2 5.2 0 0 1 5.2 5.2c0 3.7-5.2 9.2-5.2 9.2S4.8 11.7 4.8 8A5.2 5.2 0 0 1 10 2.8Z" strokeLinejoin="round" />
      <circle cx="10" cy="8" r="1.8" />
    </svg>
  ),
  phone: (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <rect x="5.5" y="2.5" width="9" height="15" rx="2" />
      <path d="M9 14.8h2" strokeLinecap="round" />
    </svg>
  ),
  report: (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <path d="M5.5 3h6l3 3v11h-9V3Z" strokeLinejoin="round" />
      <path d="M8 9.5h4M8 12.5h4" strokeLinecap="round" />
    </svg>
  ),
  data: (
    <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <ellipse cx="10" cy="5.5" rx="6" ry="2.2" />
      <path d="M4 5.5v9c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2v-9M4 10c0 1.2 2.7 2.2 6 2.2s6-1 6-2.2" />
    </svg>
  ),
};

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const { pathname, search } = useLocation();
  const [backend, setBackend] = useState<BackendStatus>(OFFLINE_BACKEND);
  const [switchingModel, setSwitchingModel] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);

  const handleModelChange = async (nextModel: string) => {
    setSwitchingModel(true);
    const updated = await selectOllamaModel(nextModel);
    if (updated) {
      setBackend(updated);
      window.dispatchEvent(new CustomEvent('night-alley-backend-update', { detail: updated }));
    }
    setSwitchingModel(false);
  };

  useEffect(() => {
    let alive = true;
    checkBackendHealth().then((st) => {
      if (alive) setBackend(st);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    setMobileMenu(false);
  }, [pathname, search]);

  const tab = new URLSearchParams(search).get('tab') ?? 'map';
  const change = backtestChange();

  const b2gNav: NavItem[] = [
    { to: '/', label: '야간 관제 지도', badge: `${site.alleys.length}곳`, end: true, icon: Ic.map },
    { to: '/?tab=forecast', label: '역 혼잡·우회', icon: Ic.forecast },
    { to: '/?tab=whatif', label: '보상·PoC 시뮬레이터', icon: Ic.whatif },
    { to: '/?tab=agents', label: 'AI 에이전트 팀', badge: '5단계', icon: Ic.agents },
  ];

  const fieldNav: NavItem[] = [
    { to: '/?tab=coach', label: '상인 예보·손익', badge: '알림톡', icon: Ic.coach },
    { to: '/?tab=citizen', label: '시민 야간 가이드', badge: '현장QR', icon: Ic.citizen },
  ];

  const subNav: NavItem[] = [
    { to: '/m', label: '상인 모바일 앱', icon: Ic.phone },
    { to: `/r/${firstEvent}`, label: '구청 A4 리포트', icon: Ic.report },
    { to: '/data', label: '데이터·API 연동', badge: `${datasets.length}종`, icon: Ic.data },
  ];

  const isDashActive = (to: string) => {
    if (pathname !== '/') return false;
    if (to === '/') return tab === 'map' || !['agents', 'coach', 'citizen', 'forecast', 'whatif'].includes(tab);
    return to === `/?tab=${tab}`;
  };

  // 상인 모바일 앱(/m)은 휴대폰 폭에서 앱처럼 단독 표시
  const isMerchantStandalone = pathname.startsWith('/m');

  return (
    <div className="ws" data-section={pathname.split('/')[1] || 'dashboard'}>
      <a className="skip" href="#main">
        본문으로 건너뛰기
      </a>

      {/* 좌측 고정 사이드바 (Apple / Linear / CAP2ALL·조례영향 스타일) */}
      <aside className={`ws-side ${mobileMenu ? 'open' : ''}`} aria-label="주 메뉴">
        <div className="ws-brand-box">
          <NavLink to="/" className="ws-brand">
            <span className="ws-logo" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none">
                <path
                  d="M15.6 14.9A6.2 6.2 0 0 1 9.1 8.4c0-1.1.3-2.1.8-3a6.5 6.5 0 1 0 8.7 8.7c-.9.5-1.9.8-3 .8Z"
                  fill="#fff0b8"
                />
                <circle cx="16.8" cy="6.6" r="1.35" fill="#f7c966" />
                <circle cx="19.2" cy="9.4" r="0.85" fill="#fff0b8" opacity="0.85" />
              </svg>
            </span>
            <div>
              <strong>{SERVICE_NAME}</strong>
              <span className="ws-brand-sub">{site.name} 야간 관제</span>
            </div>
          </NavLink>
        </div>

        <div className="ws-site-pill">
          <span className="ws-site-dot" aria-hidden="true" />
          <strong>{site.name}</strong>
          <span>시범지</span>
        </div>

        <nav className="ws-nav">
          <p className="ws-nav-label">구청·운영사 관제 (B2G)</p>
          <ul>
            {b2gNav.map((it) => (
              <li key={it.to}>
                <NavLink to={it.to} className={() => (isDashActive(it.to) ? 'active' : undefined)}>
                  <span className="ws-ic">{it.icon}</span>
                  <span className="ws-lbl">{it.label}</span>
                  {it.badge && <span className="ws-badge">{it.badge}</span>}
                </NavLink>
              </li>
            ))}
          </ul>

          <p className="ws-nav-label" style={{ marginTop: 14 }}>
            현장 배포 채널 (무설치)
          </p>
          <ul>
            {fieldNav.map((it) => (
              <li key={it.to}>
                <NavLink to={it.to} className={() => (isDashActive(it.to) ? 'active' : undefined)}>
                  <span className="ws-ic">{it.icon}</span>
                  <span className="ws-lbl">{it.label}</span>
                  {it.badge && <span className="ws-badge">{it.badge}</span>}
                </NavLink>
              </li>
            ))}
          </ul>

          <p className="ws-nav-label" style={{ marginTop: 14 }}>
            전용 화면 · 증빙
          </p>
          <ul>
            {subNav.map((it) => (
              <li key={it.to}>
                <NavLink to={it.to} className={({ isActive }) => (isActive ? 'active' : undefined)}>
                  <span className="ws-ic">{it.icon}</span>
                  <span className="ws-lbl">{it.label}</span>
                  {it.badge && <span className="ws-badge">{it.badge}</span>}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        {/* 실데이터 근거 요약 (CAP2ALL 좌측 하단 패턴) */}
        <div className="ws-evidence">
          <p className="ws-ev-title">데이터 근거</p>
          <dl>
            <div>
              <dt>서울 열린데이터</dt>
              <dd className="num">{datasets.length}종</dd>
            </div>
            <div>
              <dt>실시간 수집</dt>
              <dd className="num">{nf.format(collectionFile.records)}건</dd>
            </div>
            <div>
              <dt>예측 오차 개선</dt>
              <dd className="num">{change !== null ? signedPct(change) : '—'}</dd>
            </div>
          </dl>
        </div>

        {/* 실시간 백엔드 · Ollama 연결 상태 카드 */}
        <div className="ws-conn">
          <div className="ws-conn-top">
            <span className={`ws-conn-dot ${backend.connected ? 'ok' : 'local'}`} aria-hidden="true" />
            <div className="ws-conn-meta">
              <strong>{formatBackendBadge(backend)}</strong>
              <span>
                {backend.connected
                  ? backend.provider === 'ollama'
                    ? '로컬 Ollama LLM · SSE 실시간'
                    : 'FastAPI SSE 실시간 실행'
                  : '백엔드 없이 엔진 직접 계산'}
              </span>
            </div>
          </div>
          {backend.connected && backend.provider === 'ollama' && backend.availableModels.length > 1 && (
            <label className="ws-model-pick">
              <span className="visually-hidden">Ollama 모델 선택</span>
              <select
                value={backend.model ?? ''}
                disabled={switchingModel}
                onChange={(e) => void handleModelChange(e.target.value)}
              >
                {backend.availableModels.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </aside>

      {/* 우측 본문 영역 */}
      <div className="ws-main">
        {/* 모바일용 얇은 상단 바 */}
        {!isMerchantStandalone && (
          <header className="ws-mobile-bar">
            <NavLink to="/" className="ws-mobile-brand">
              <span className="ws-logo sm" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none">
                  <path
                    d="M15.6 14.9A6.2 6.2 0 0 1 9.1 8.4c0-1.1.3-2.1.8-3a6.5 6.5 0 1 0 8.7 8.7c-.9.5-1.9.8-3 .8Z"
                    fill="#fff0b8"
                  />
                  <circle cx="16.8" cy="6.6" r="1.4" fill="#f7c966" />
                </svg>
              </span>
              <strong>{SERVICE_NAME}</strong>
            </NavLink>
            <button
              type="button"
              className="ws-menu-btn"
              aria-expanded={mobileMenu}
              onClick={() => setMobileMenu((v) => !v)}
            >
              {mobileMenu ? '닫기' : '메뉴'}
            </button>
          </header>
        )}

        {isSample && (
          <div className="ws-sample-bar" role="note">
            예시 데이터로 동작하는 시제품입니다. 화면의 숫자는 실측 교체 전 개발용 샘플입니다.
          </div>
        )}

        {isPresent() && <DemoBar />}

        <main id="main" className="ws-content">
          {children}
        </main>

        <SourceStrip />
      </div>
    </div>
  );
}
