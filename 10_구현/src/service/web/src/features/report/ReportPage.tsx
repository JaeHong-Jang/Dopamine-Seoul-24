// 행사 측정 리포트 한 장 (F6): 자치구에 파는 물건. A4 인쇄에 맞춘다
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { eventById, isSample, site, siteFile } from '../../data';
import type { EventInfo } from '../../data/types';
import { bandAt, SPILL_START_MIN } from '../../lib/analysis';
import { md, nf } from '../../lib/format';
import { LineChart, type Line } from '../../components/charts/LineChart';
import { BandBars } from '../../components/charts/BandBars';
import { MiniGrid } from '../../components/map/MiniGrid';
import { KindTag, WrittenBy } from '../../components/evidence/Evidence';
import { currentMode } from '../../app/ModePill';
import { SERVICE_NAME } from '../../app/brand';
import { dwellText, eventMetrics, type EventMetrics } from './metrics';
import { EffectSection } from './EffectSection';
import './report.css';

const WEAK_PCT = 30; // 이 아래면 "약하게 번졌다"로 본다

export function ReportPage() {
  const { eventId = '' } = useParams();
  const event = eventById(eventId);
  if (!event) {
    return (
      <section className="container" style={{ padding: '120px 0' }}>
        <h1>리포트를 찾을 수 없어요</h1>
        <Link to="/gu/reports">리포트 목록으로</Link>
      </section>
    );
  }

  const metrics = eventMetrics(eventId);
  return (
    <ReportSheet event={event} hasReplay={Boolean(metrics)}>
      {metrics ? (
        <ReplaySections metrics={metrics} />
      ) : (
        <>
          <section>
            <h2 className="sheet-h2">행사 종료 후 골목 확산</h2>
            <p>이 행사의 인구 관측 자료를 기다리고 있어요. 자료가 준비되면 거리별 확산과 체류 시간을 확인할 수 있습니다.</p>
          </section>
          <EffectSection key={event.id} eventId={event.id} />
        </>
      )}
    </ReportSheet>
  );
}

function ReportSheet({ event, hasReplay, children }: { event: EventInfo; hasReplay: boolean; children: ReactNode }) {
  return (
    <article className="report">
      <div className="report-actions container no-print">
        <Link to="/gu/reports">‹ 리포트 목록</Link>
        <button type="button" className="btn btn-primary" onClick={() => window.print()}>
          인쇄 · PDF로 저장
        </button>
      </div>
      <div className="sheet">
        <header className="sheet-head">
          <p className="eyebrow-dark">
            {hasReplay ? '행사 주변 골목 확산 측정 리포트' : '행사 주변 골목 운영 리포트'} {isSample && <KindTag kind="sample" />}
          </p>
          <h1 className="sheet-title">{event.name}</h1>
          <p className="muted">
            {md(event.date)}({event.weekday}) {event.start}~{event.end} · {site.name} · 작성 {SERVICE_NAME}
          </p>
        </header>
        {children}
      </div>
    </article>
  );
}

function ReplaySections({ metrics }: { metrics: EventMetrics }) {
  const { event, replay, series, peakIdx, peakTime, radius, dwell, alleys, topAlley } = metrics;
  const mapIdx = peakIdx ?? Math.max(0, replay.times.length - 1);
  const values = Object.fromEntries(Object.entries(replay.deltaPct).map(([id, arr]) => [id, arr[mapIdx]]));
  const weakFar = alleys.filter((a) => a.distanceM >= 600 && a.value !== null && a.value < WEAK_PCT);
  const near = alleys.filter((a) => a.distanceM < 600);

  // 시간 그래프: 거리 띠를 시작 거리로 골라 그린다 (띠 구성이 바뀌어도 순서에 기대지 않음)
  const pick: { min: number | 'open'; style: Line['style'] }[] = [
    { min: 0, style: 'measured' },
    { min: 250, style: 'forecast' },
    { min: 500, style: 'accent' },
    { min: 'open', style: 'muted' },
  ];
  const lines: Line[] = pick
    .map(({ min, style }) => {
      const r = bandAt(series, min);
      return r ? { id: r.band.id, label: min === 0 ? `행사장 ${r.band.label}` : r.band.label, values: r.values, style } : null;
    })
    .filter((x): x is Line => x !== null);

  // 다음 행사 제안: 데이터가 확인해 주는 조건에서만 문장을 만든다 (숫자는 이 계산값만)
  const advice: string[] = [];
  if (dwell && !dwell.censored)
    advice.push(`종료 후 ${dwell.min}분이 지나면 행사장 250m 안 증가가 +20% 아래로 내려갑니다. 골목 안내는 이 ${dwell.min}분 안에 내보내는 것이 좋겠습니다.`);
  if (weakFar.length)
    advice.push(
      `${weakFar.map((a) => a.name).join(', ')}은 평소 대비 최대 ${weakFar.map((a) => a.shown).join(', ')}로 +${WEAK_PCT}%에 못 미쳤습니다. 다음 행사에서 이 골목 방향 안내나 보상을 시험해 볼 만합니다.`,
    );
  if (radius.radius !== null)
    advice.push(`${radius.atTime} 기준 확산 반경은 ${nf.format(radius.radius)}m입니다. 이 거리까지는 띠마다 평소 대비 +${radius.thresholdPct}% 이상이었습니다.`);
  if (!advice.length) advice.push('이번 행사는 제안을 만들 만큼 측정 구간이 충분하지 않습니다.');

  return (
    <>
      <section className="sheet-kpis" aria-label="핵심 숫자">
        <div>
          <p className="kpi-label">가장 가까운 골목 최대 증감</p>
          <p className="kpi-val num">{topAlley ? topAlley.shown : '—'}</p>
          <p className="caption">{topAlley ? `${topAlley.name}(${nf.format(topAlley.distanceM)}m) · ${topAlley.time}` : '종료 후 자료 없음'}</p>
        </div>
        <div>
          <p className="kpi-label">확산 반경</p>
          <p className="kpi-val num">{radius.radius === null ? '—' : `${nf.format(radius.radius)}m`}</p>
          <p className="caption">
            {radius.radius === null
              ? '측정 구간 부족'
              : `종료 ${SPILL_START_MIN}분 뒤 확산이 가장 컸던 ${radius.atTime} 기준, 끊김 없이 +${radius.thresholdPct}% 이상인 거리`}
          </p>
        </div>
        <div>
          <p className="kpi-label">종료 후 머문 시간</p>
          <p className="kpi-val num">{dwellText(dwell)}</p>
          <p className="caption">행사장 250m 안 증감이 +20% 아래로 떨어질 때까지</p>
        </div>
      </section>

      <section className="sheet-row">
        <div className="sheet-map">
          <h2 className="sheet-h2">{peakTime ?? replay.times[mapIdx]} 격자별 평소 대비</h2>
          <MiniGrid
            cells={siteFile.cells}
            cellSizeM={site.cellSizeM}
            values={values}
            venue={site.venue}
            stations={site.stations}
            alleys={site.alleys}
            compact
            ariaLabel={`${replay.times[mapIdx]} 250m 격자 증감 지도`}
          />
        </div>
        <div>
          <h2 className="sheet-h2">거리별 평소 대비 ({replay.times[mapIdx]})</h2>
          <BandBars rows={series.map((s) => ({ label: s.band.label, value: s.values[mapIdx] }))} max={150} />
          <h2 className="sheet-h2" style={{ marginTop: 24 }}>
            골목별 최대 증감 (종료 후)
          </h2>
          <table className="tbl tbl-plain">
            <tbody>
              {alleys.map((a) => (
                <tr key={a.id}>
                  <th scope="row">{a.name}</th>
                  <td className="num">{nf.format(a.distanceM)}m</td>
                  <td className="num strong">{a.shown}</td>
                  <td className="num muted">{a.time ?? ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2 className="sheet-h2">시간에 따른 변화</h2>
        <LineChart times={replay.times} lines={lines} markers={[{ at: event.end, label: '종료' }]} unit="%" ariaLabel="거리 띠별 평소 대비 증감 시계열" />
      </section>

      <EffectSection key={event.id} eventId={event.id} />

      <section className="sheet-advice">
        <h2 className="sheet-h2">
          다음 행사에 대한 제안 <WrittenBy mode={currentMode} />
        </h2>
        <ol>
          {advice.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ol>
        {near.length > 0 && <p className="caption">행사장 600m 안 골목: {near.map((a) => `${a.name} ${a.shown}`).join(' · ')}</p>}
      </section>

      <section className="sheet-method">
        <h2 className="sheet-h2">데이터와 방법</h2>
        <ul>
          <li>서울 생활인구 250m 격자(OA-23016)를 행사 당일과 평소 같은 요일·시간대 평균으로 비교했습니다.</li>
          <li>행사 일정은 서울시 문화행사 정보(OA-15486)에서 가져왔습니다.</li>
          <li>한계: 생활인구는 추정 인구이며 실제 매출이 아닙니다. 비교군이 없는 전후 비교라 날씨·다른 행사의 영향을 따로 떼지 못했습니다.</li>
          {isSample && <li>이 리포트의 숫자는 화면 개발용 예시 데이터입니다.</li>}
        </ul>
      </section>
    </>
  );
}
