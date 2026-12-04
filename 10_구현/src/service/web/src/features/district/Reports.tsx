// 예정 행사의 운영 리포트와 지난 행사의 확산 측정 리포트 목록
import { Link } from 'react-router';
import { eventsFile, isSample } from '../../data';
import { md } from '../../lib/format';
import { KindTag } from '../../components/evidence/Evidence';
import { dwellText, eventMetrics } from '../report/metrics';

export function Reports() {
  const upcoming = eventsFile.upcoming;

  return (
    <section className="container d-page">
      <header className="d-head">
        <p className="eyebrow-dark">
          행사 측정 리포트 {isSample && <KindTag kind="sample" />}
        </p>
        <h1 className="d-title">행사 하나마다 리포트 한 장</h1>
        <p className="muted">다가오는 행사의 방문 기록과 지난 행사의 골목 확산을 확인하세요.</p>
      </header>
      <ul className="report-list">
        <li className="card card-alt report-item">
          <div>
            <h2 className="card-title">{upcoming.name}</h2>
            <p className="muted small">{md(upcoming.date)}({upcoming.weekday}) {upcoming.start}~{upcoming.end}</p>
          </div>
          <p className="muted small">방문 기록 · 확산 관측 대기</p>
          <Link className="btn btn-ghost" to={`/r/${upcoming.id}`}>운영 리포트 열기</Link>
        </li>
        {eventsFile.past.map((e) => {
          const m = eventMetrics(e.id);
          if (!m) return null;
          return (
            <li key={e.id} className="card card-alt report-item">
              <div>
                <h2 className="card-title">{e.name}</h2>
                <p className="muted small">
                  {md(e.date)}({e.weekday}) {e.start}~{e.end}
                </p>
              </div>
              <dl className="mini-metrics">
                <div>
                  <dt>확산 반경</dt>
                  <dd className="num">{m.radius.radius === null ? '—' : `${m.radius.radius}m`}</dd>
                </div>
                <div>
                  <dt>가장 가까운 골목 최대</dt>
                  <dd className="num">{m.topAlley?.shown ?? '—'}</dd>
                </div>
                <div>
                  <dt>종료 후 머문 시간</dt>
                  <dd className="num">{dwellText(m.dwell)}</dd>
                </div>
              </dl>
              <Link className="btn btn-ghost" to={`/r/${e.id}`}>
                리포트 열기
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
