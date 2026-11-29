// 리포트 목록: 지난 행사마다 핵심 숫자 3개와 리포트 바로가기
import { Link } from 'react-router';
import { eventsFile, isSample } from '../../data';
import { md } from '../../lib/format';
import { KindTag } from '../../components/evidence/Evidence';
import { dwellText, eventMetrics } from '../report/metrics';

export function Reports() {
  return (
    <section className="container d-page">
      <header className="d-head">
        <p className="eyebrow-dark">
          행사 측정 리포트 {isSample && <KindTag kind="sample" />}
        </p>
        <h1 className="d-title">행사 하나마다 리포트 한 장</h1>
        <p className="muted">행사가 끝난 다음 날, 주변 골목에 얼마나 번졌는지를 숫자로 받아 보세요.</p>
      </header>
      <ul className="report-list">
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
