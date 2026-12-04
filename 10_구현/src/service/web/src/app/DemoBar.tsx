// 발표 모드에서 같은 행사의 예보, 약속, 방문 기록을 잇는다.
import { Link, useLocation } from 'react-router';
import { eventsFile } from '../data';

const steps = [
  { to: '/?tab=forecast', path: '/', tab: 'forecast', label: '예보' },
  { to: '/m', path: '/m', label: '상인 기준선' },
  { to: '/?tab=citizen&arm=B', path: '/', tab: 'citizen', label: '시민 방문 약속' },
  { to: `/r/${eventsFile.upcoming.id}`, path: `/r/${eventsFile.upcoming.id}`, label: '같은 행사 리포트' },
];

export function DemoBar() {
  const { pathname, search } = useLocation();
  const tab = new URLSearchParams(search).get('tab');

  return (
    <nav className="demo-bar" aria-label="시연 순서">
      {steps.map((step) => {
        const active = pathname === step.path && (step.tab === undefined || step.tab === tab);
        return (
          <Link key={step.to} to={step.to} className={active ? 'active' : undefined} aria-current={active ? 'step' : undefined}>
            {step.label}
          </Link>
        );
      })}
    </nav>
  );
}
