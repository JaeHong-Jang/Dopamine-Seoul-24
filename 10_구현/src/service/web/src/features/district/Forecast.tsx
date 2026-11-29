// 다가오는 행사 예보 (F3 화면) + 역 혼잡 시 골목 우회 안내 지도 (F8)
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { alleyById, eventsFile, forecastFile, isSample, site, siteFile, stationById } from '../../data';
import { outlookFor, vsBaselinePct, type AlleyOutlook } from '../../lib/actions';
import { toMeters } from '../../components/map/geo';
import { toMin } from '../../lib/analysis';
import { md, mdhm, nf, signedPct } from '../../lib/format';
import { TimeBand } from '../../components/charts/TimeBand';
import { LineChart } from '../../components/charts/LineChart';
import { MiniGrid } from '../../components/map/MiniGrid';
import { KindTag } from '../../components/evidence/Evidence';

// 역 출구 인원이 기준을 넘는 첫 구간
function overWindow(series: { time: string; exits: number }[], threshold: number) {
  const over = series.filter((s) => s.exits > threshold);
  if (!over.length) return null;
  return { from: over[0].time, to: over[over.length - 1].time, peak: Math.max(...over.map((s) => s.exits)) };
}

export function Forecast() {
  const up = eventsFile.upcoming;
  const outlooks = site.alleys.map((a) => outlookFor(forecastFile, a.id)).filter((x): x is AlleyOutlook => x !== null);
  const [sel, setSel] = useState(outlooks[0]?.alleyId ?? '');
  const [copied, setCopied] = useState(false);
  const o = outlooks.find((x) => x.alleyId === sel);

  // 혼잡을 볼 역: 예보가 있는 역 중 행사장에서 가장 가까운 역
  const dist = (p: [number, number]) => Math.hypot(...toMeters(site.venue.lngLat, p));
  const stationsWithForecast = forecastFile.stations
    .map((f) => ({ f, s: stationById(f.stationId) }))
    .filter((x): x is { f: (typeof forecastFile.stations)[number]; s: NonNullable<ReturnType<typeof stationById>> } => !!x.s)
    .sort((a, b) => dist(a.s.lngLat) - dist(b.s.lngLat));
  const st = stationsWithForecast[0]?.f;
  const station = stationsWithForecast[0]?.s;
  const win = st ? overWindow(st.series, st.threshold) : null;

  // 행사장에서 가장 가까운 골목을 지나, 그 골목에서 가장 가까운 다른 역으로 안내한다
  const detourAlley = [...site.alleys].sort((a, b) => a.distanceM - b.distanceM)[0];
  const d2 = (p: [number, number], q: [number, number]) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
  const altStation = stationsWithForecast
    .filter(
      ({ s, f }) =>
        s.id !== station?.id &&
        win &&
        f.series.filter((x) => toMin(x.time) >= toMin(win.from) && toMin(x.time) <= toMin(win.to)).every((x) => x.exits <= f.threshold),
    )
    .map(({ s }) => s)
    .sort((a, b) => d2(a.lngLat, detourAlley.lngLat) - d2(b.lngLat, detourAlley.lngLat))[0];

  // 예보 골목 증감을 미니 지도에 표시할 값 맵
  const forecastMapValues = useMemo(() => {
    const out: Record<string, number> = {};
    outlooks.forEach((x) => {
      const a = alleyById(x.alleyId);
      const pct = vsBaselinePct(x);
      if (a && pct !== null) out[a.cellId] = pct * 2;
    });
    return out;
  }, [outlooks]);

  const draftMessage = win
    ? `${win.from}~${win.to} ${station?.name ?? ''}이 붐빌 예정이에요.${
        altStation
          ? ` ${detourAlley.name}을 지나 ${altStation.name}으로 가면 이 시간에 혼잡 기준을 넘지 않을 것으로 보여요.`
          : ' 같은 시간에 덜 붐비는 다른 역을 찾지 못했어요.'
      }`
    : '오늘은 혼잡 기준을 넘는 시간이 없어요.';

  const copyDraft = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(draftMessage).catch(() => {});
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section className="container d-page">
      <header className="d-head">
        <p className="eyebrow-dark">
          다가오는 행사 예보 <KindTag kind={isSample ? 'sample' : 'forecast'} />
        </p>
        <h1 className="d-title">
          {md(up.date)}({up.weekday}) {up.name} · {up.end} 종료
        </h1>
        <p className="muted">
          골목 앞을 지나는 사람 수를 30분 단위로 예측했어요. 계산 {mdhm(forecastFile.computedAt)} · 평소 마감 {forecastFile.assumptions.usualClose} 가정
        </p>
      </header>

      <div className="d-grid">
        <div className="card card-alt">
          <div className="card-head-row">
            <h2 className="card-title">골목별 오늘 밤</h2>
            <span className="caption">행을 누르면 오른쪽 그래프가 바뀝니다</span>
          </div>
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">골목</th>
                <th scope="col">행사장 거리</th>
                <th scope="col">늘기 시작</th>
                <th scope="col">가장 많은 30분</th>
                <th scope="col">평소 대비</th>
              </tr>
            </thead>
            <tbody>
              {outlooks.map((x) => {
                const a = alleyById(x.alleyId)!;
                const pct = vsBaselinePct(x);
                return (
                  <tr key={x.alleyId} aria-selected={x.alleyId === sel} onClick={() => setSel(x.alleyId)}>
                    <th scope="row">
                      <button type="button" className="linklike" onClick={() => setSel(x.alleyId)}>
                        {a.name}
                      </button>
                    </th>
                    <td className="num">{nf.format(a.distanceM)}m</td>
                    <td className="num">{x.riseFrom ?? '—'}</td>
                    <td className="num">
                      {x.peak.time} · {nf.format(x.peak.p50)}명
                    </td>
                    <td className="num strong">
                      <span className={`lift-pill ${pct !== null && pct >= 15 ? 'high' : ''}`}>
                        {pct === null ? '—' : signedPct(pct)}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {o && (
          <div className="card card-alt">
            <div className="card-head-row">
              <h2 className="card-title">{alleyById(o.alleyId)?.name} 시간대별</h2>
              <Link to={`/m?alley=${o.alleyId}`} className="small">
                상인 화면으로 보기 ›
              </Link>
            </div>
            <TimeBand series={o.series} highlight={o.extendUntil ? { from: forecastFile.assumptions.usualClose, to: o.extendUntil } : null} />
            <p className="caption" style={{ marginTop: 8 }}>
              파란 칸은 평소 마감({forecastFile.assumptions.usualClose}) 뒤에도 평소보다 15% 이상 많은 시간이에요.
            </p>
          </div>
        )}
      </div>

      {st && station && (
        <div className="card card-alt d-detour-wrap">
          <div className="d-detour">
            <div>
              <h2 className="card-title">
                역 혼잡 안내 <span className="muted small">(분산 안내)</span>
              </h2>
              <LineChart
                times={st.series.map((s) => s.time)}
                lines={[{ id: 'exits', label: `${station.name} 10분 출구 인원 (예측)`, values: st.series.map((s) => s.exits), style: 'forecast' }]}
                threshold={{ value: st.threshold, label: `혼잡 기준 ${nf.format(st.threshold)}명` }}
                markers={[{ at: up.end, label: '종료' }]}
                height={200}
                ariaLabel={`${station.name} 출구 인원 예측`}
              />
              <div className="detour-card" style={{ marginTop: 16 }}>
                <div className="card-head-row">
                  <p className="eyebrow-dark">안내 문구 (역 전광판·알림용 초안)</p>
                  {win && (
                    <button type="button" className="btn btn-quiet btn-sm" onClick={copyDraft}>
                      {copied ? '복사했어요' : '문구 복사'}
                    </button>
                  )}
                </div>
                <p className="detour-text">{draftMessage}</p>
                {win && (
                  <p className="caption">
                    기준 초과 구간: {win.from}~{win.to}, 최대 {nf.format(win.peak)}명/10분. 실제 보행 소요 시간은 현장 측정 전입니다.
                  </p>
                )}
              </div>
            </div>

            <div className="detour-map-box">
              <p className="eyebrow-dark" style={{ marginBottom: 8 }}>
                우회 동선 미리보기
              </p>
              <MiniGrid
                cells={siteFile.cells}
                cellSizeM={site.cellSizeM}
                values={forecastMapValues}
                venue={site.venue}
                stations={site.stations}
                alleys={site.alleys}
                detour={win && altStation ? { alley: detourAlley, congestedStation: station, altStation } : null}
                compact
                ariaLabel="역 혼잡 시 골목 우회 분산 경로 지도"
              />
              <div className="detour-legend">
                <span>
                  <i className="dl-hot" /> 혼잡 예상 ({station.name})
                </span>
                {altStation && (
                  <span>
                    <i className="dl-alt" /> 우회 경로 ({detourAlley.name} → {altStation.name})
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
