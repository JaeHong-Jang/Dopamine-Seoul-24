// 상단 탐색: 통합 대시보드 중심 5개 최상위 화면 + 실시간 백엔드/에이전트 모드 표시
import { NavLink } from 'react-router';
import { ModePill } from './ModePill';
import { SERVICE_NAME } from './brand';

const items = [
  { to: '/', label: '통합 대시보드', end: true },
  { to: '/m', label: '상인 앱' },
  { to: '/r/ev-a', label: '구청 리포트' },
  { to: '/data', label: '데이터·검증' },
  { to: '/intro', label: '소개' },
];

export function GlobalNav() {
  return (
    <header className="gnav">
      <div className="gnav-inner">
        <NavLink to="/" className="gnav-brand" aria-label={`${SERVICE_NAME} 통합 대시보드로`}>
          {SERVICE_NAME}
        </NavLink>
        <nav aria-label="주요 화면">
          <ul className="gnav-list">
            {items.map((it) => (
              <li key={it.to}>
                <NavLink to={it.to} end={it.end} className={({ isActive }) => (isActive ? 'active' : undefined)}>
                  {it.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <ModePill />
      </div>
    </header>
  );
}
