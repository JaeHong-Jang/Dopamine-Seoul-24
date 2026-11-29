// 지난 행사: 그날 우리 골목이 평소보다 얼마나 붐볐는지 (측정 리포트의 상인용 요약)
import { Link } from 'react-router';
import { alleyById, eventsFile, isSample, replaysFile } from '../../data';
import { alleyPeak } from '../../lib/analysis';
import { md, signedPct } from '../../lib/format';
import { LineChart } from '../../components/charts/LineChart';
import { KindTag } from '../../components/evidence/Evidence';

export function Past({ alleyId }: { alleyId: string }) {
  const alley = alleyById(alleyId)!;
  return (
    <div className="past">
      <h2 className="m-title">지난 행사 때 {alley.name}</h2>
      {eventsFile.past.length === 0 && <p className="muted">아직 지난 행사 기록이 없어요.</p>}
      {[...eventsFile.past].sort((a, b) => b.date.localeCompare(a.date)).map((e) => {
        const r = replaysFile.replays[e.id];
        const p = r ? alleyPeak(r, alley.cellId, e) : null;
        if (!r || !p) return null;
        return (
          <section key={e.id} className="past-item">
            <p className="m-event">
              {md(e.date)}({e.weekday}) {e.name} · {e.end} 종료
            </p>
            <p className="past-big">
              평소보다 최대 <strong className="num">{signedPct(p.value)}</strong>
              <span className="muted"> · {p.time}</span> <KindTag kind={isSample ? 'sample' : 'measured'} />
            </p>
            <LineChart
              times={r.times}
              lines={[{ id: 'd', label: '우리 골목 평소 대비 (%)', values: r.deltaPct[alley.cellId], style: 'measured' }]}
              markers={[{ at: e.end, label: '종료' }]}
              unit="%"
              height={170}
              ariaLabel={`${e.name} 날 ${alley.name} 평소 대비 증감`}
            />
            <Link to={`/r/${e.id}`} className="past-link">
              구청용 전체 리포트 보기 ›
            </Link>
          </section>
        );
      })}
    </div>
  );
}
