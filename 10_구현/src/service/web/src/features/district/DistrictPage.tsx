// 구청·행사 담당 화면: 다시 보기 / 예보 / 가정 실험 / 리포트
import { NavLink, Route, Routes } from 'react-router';
import { Replay } from './Replay';
import { Forecast } from './Forecast';
import { WhatIf } from './WhatIf';
import { Reports } from './Reports';
import './district.css';

const tabs = [
  { to: '/gu', label: '다시 보기', end: true },
  { to: '/gu/forecast', label: '예보' },
  { to: '/gu/whatif', label: '가정 실험' },
  { to: '/gu/reports', label: '리포트' },
];

export function DistrictPage() {
  return (
    <div className="district">
      <nav className="d-tabs" aria-label="구청 화면 메뉴">
        <div className="container d-tabs-inner">
          <span className="d-tabs-title">구청 화면</span>
          {tabs.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.end} className={({ isActive }) => (isActive ? 'active' : undefined)}>
              {t.label}
            </NavLink>
          ))}
        </div>
      </nav>
      <Routes>
        <Route index element={<Replay />} />
        <Route path="forecast" element={<Forecast />} />
        <Route path="whatif" element={<WhatIf />} />
        <Route path="reports" element={<Reports />} />
      </Routes>
    </div>
  );
}
