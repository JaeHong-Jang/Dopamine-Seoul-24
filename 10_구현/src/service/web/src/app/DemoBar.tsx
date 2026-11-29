// 발표 모드에서만 보이는 시연 순서 막대 (통합 대시보드 -> 상인 앱 -> 리포트 -> 데이터)
import { NavLink } from 'react-router';
import { eventsFile } from '../data';

const firstEvent = eventsFile.past[0]?.id ?? '';

const steps = [
  { to: '/', label: '1 통합 대시보드', end: true },
  { to: '/?tab=coach', label: '2 에이전트·코치' },
  { to: '/?tab=forecast', label: '3 예보·우회' },
  { to: '/m', label: '4 상인 앱', end: true },
  { to: `/r/${firstEvent}`, label: '5 리포트' },
  { to: '/data', label: '6 데이터' },
];

export function DemoBar() {
  return (
    <nav className="demo-bar" aria-label="시연 순서">
      {steps.map((s) => (
        <NavLink key={s.to} to={s.to} end={s.end} className={({ isActive }) => (isActive ? 'active' : undefined)}>
          {s.label}
        </NavLink>
      ))}
    </nav>
  );
}
