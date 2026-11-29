// 소개 (심사위원 첫 화면): 애플 제품 페이지 순서. 한 구간에 이야기 하나
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { backtestChange, backtestFile, collectionFile, datasets, isSample, latestPast, site, siteFile } from '../../data';
import { bandAt, toMin } from '../../lib/analysis';
import { deltaLegend, md, nf, signedPct } from '../../lib/format';
import { MiniGrid } from '../../components/map/MiniGrid';
import { BandBars } from '../../components/charts/BandBars';
import { KindTag } from '../../components/evidence/Evidence';
import { SERVICE_NAME } from '../../app/brand';
import { dwellText, eventMetrics, type EventMetrics } from '../report/metrics';
import { Tonight } from '../merchant/Tonight';
import './intro.css';

// 소개에 쓰는 행사: 가장 최근 지난 행사 (없으면 지도·문제 구간을 숨긴다)
const metrics = latestPast ? eventMetrics(latestPast.id) : null;

// 움직임 줄이기 설정이면 자동 재생하지 않는다
const reduceMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function HeroMap({ m }: { m: EventMetrics }) {
  const { event: ev, replay, series } = m;
  // 히어로 재생 구간: 종료 30분 전 ~ 종료 90분 후
  const frames = useMemo(
    () => replay.times.map((t, i) => ({ t, i })).filter(({ t }) => toMin(t) >= toMin(ev.end) - 30 && toMin(t) <= toMin(ev.end) + 90),
    [replay, ev],
  );
  const peakFrame = Math.max(0, frames.findIndex((f) => f.i === m.peakIdx));
  const [k, setK] = useState(peakFrame);
  const [playing, setPlaying] = useState(!reduceMotion);

  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const id = window.setInterval(() => setK((v) => (v + 1) % frames.length), 1100);
    return () => window.clearInterval(id);
  }, [playing, frames.length]);

  const f = frames[k];
  if (!f) return null;
  const values = Object.fromEntries(Object.entries(replay.deltaPct).map(([id, arr]) => [id, arr[f.i]]));
  const rel = toMin(f.t) - toMin(ev.end);
  const innerVal = bandAt(series, 0)?.values[f.i] ?? 0;
  const alleyVal = bandAt(series, 500)?.values[f.i] ?? 0;

  // 핵심 시점 바로가기
  const jumpToOffset = (offsetMin: number) => {
    const target = toMin(ev.end) + offsetMin;
    const found = frames.findIndex((x) => toMin(x.t) >= target);
    if (found >= 0) {
      setPlaying(false);
      setK(found);
    }
  };
  const presets = [
    { label: '종료 전', offset: -20 },
    { label: `종료 ${ev.end}`, offset: 0 },
    { label: '확산 최대', offset: m.peakTime ? toMin(m.peakTime) - toMin(ev.end) : 20 },
    { label: '종료 +60분', offset: 60 },
  ];

  return (
    <figure className="hero-map">
      <div className="hero-map-bar">
        <div className="hero-live-stats">
          <div className="hero-stat">
            <span className="hero-stat-k">행사장 0~250m</span>
            <strong className="hero-stat-v num warm">{signedPct(innerVal)}</strong>
          </div>
          <div className="hero-stat">
            <span className="hero-stat-k">주변 골목 500~750m</span>
            <strong className="hero-stat-v num">{signedPct(alleyVal)}</strong>
          </div>
        </div>
        <div className="hero-presets" role="group" aria-label="시점 바로가기">
          {presets.map((p) => {
            const active = Math.abs(rel - p.offset) <= 5;
            return (
              <button
                key={p.label}
                type="button"
                className={active ? 'active' : ''}
                onClick={() => jumpToOffset(p.offset)}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      <MiniGrid
        cells={siteFile.cells}
        cellSizeM={site.cellSizeM}
        values={values}
        venue={site.venue}
        stations={site.stations}
        alleys={site.alleys}
        ariaLabel={`${ev.name} 전후 동대문·DDP 250m 격자 인원 변화 재생`}
      />

      <figcaption className="hero-controls">
        <button
          type="button"
          className="hero-play"
          onClick={() => setPlaying((v) => !v)}
          aria-label={playing ? '지도 재생 멈춤' : '지도 재생 시작'}
        >
          {playing ? '❚❚' : '▶'}
        </button>
        <div className="hero-clock-box">
          <span className="num hero-clock">{f.t}</span>
          <span className="hero-rel">{rel === 0 ? '행사 종료' : rel > 0 ? `종료 후 ${rel}분` : `종료 ${-rel}분 전`}</span>
        </div>
        <input
          type="range"
          className="hero-range"
          min={0}
          max={frames.length - 1}
          value={k}
          onChange={(e) => {
            setPlaying(false);
            setK(Number(e.target.value));
          }}
          aria-label="히어로 지도 시각 조절"
        />
        <div className="hero-legend" aria-label="색상 범례">
          {deltaLegend.slice(2).map((l) => (
            <span key={l.label}>
              <i style={{ background: l.color }} />
              {l.label}
            </span>
          ))}
        </div>
        <span className="hero-cap">
          동대문·DDP 실지형 위 250m 생활인구 격자 (평소 같은 요일·시간대 대비) {isSample && '· 예시 데이터'}
        </span>
      </figcaption>
    </figure>
  );
}

export function IntroPage() {
  const m = metrics;
  const change = backtestChange();
  const days = Math.max(1, Math.round((Date.parse(collectionFile.lastAt) - Date.parse(collectionFile.startedAt)) / 86400000));

  return (
    <div className="intro">
      {/* 0. 히어로 */}
      <section className="hero on-night">
        <div className="container hero-inner">
          <p className="hero-name">{SERVICE_NAME}</p>
          <h1 className="hero-title">
            행사는 끝났는데,
            <br />
            골목은 조용합니다.
          </h1>
          <p className="hero-lead">
            행사가 끝난 뒤 90분, 오늘 밤 몇 시에 몇 명이 우리 골목을 지나갈지 상인에게 미리 알려 드립니다.
            <br />
            실제로 얼마나 번졌는지는 다음 날 구청에 리포트로 드립니다.
          </p>
          <div className="hero-ctas">
            <Link to="/m" className="btn btn-primary">
              상인 화면 열기
            </Link>
            <Link to="/gu" className="btn btn-ghost">
              지난 행사 다시 보기
            </Link>
          </div>
          {m && <HeroMap m={m} />}
        </div>
      </section>

      {/* 1. 문제 (지난 행사 측정이 있을 때만) */}
      {m && m.peakIdx !== null && m.radius.radius !== null && (
        <section className="sec">
          <div className="container sec-grid">
            <div>
              <p className="sec-eyebrow">문제</p>
              <h2 className="sec-title">
                사람은 몰리는데,
                <br />몇 블록만 지나면 평소와 같아요.
              </h2>
              <p className="sec-lead">
                {m.event.name}이 끝나고 {m.radius.atTime} 기준, 평소보다 +{m.radius.thresholdPct}% 이상 늘어난 곳은 행사장에서 {nf.format(m.radius.radius)}m 안까지였습니다.
                골목 상인은 늘어난 사람들이 언제 앞을 지나가는지 미리 알 방법이 없습니다.
              </p>
              <p className="caption">
                서울 생활인구 250m 격자(OA-23016) · {md(m.event.date)} {m.peakTime} 기준 {isSample && <KindTag kind="sample" />}
              </p>
            </div>
            <div className="card card-alt">
              <p className="card-k">행사장에서 거리별 · 평소 대비 ({m.peakTime})</p>
              <BandBars rows={m.series.map((b) => ({ label: b.band.label, value: b.values[m.peakIdx!] }))} max={150} />
            </div>
          </div>
        </section>
      )}

      {/* 2. 이렇게 풉니다 */}
      <section className="sec sec-alt">
        <div className="container">
          <p className="sec-eyebrow">이렇게 풉니다</p>
          <h2 className="sec-title">예보하고, 재고, 다시 고칩니다.</h2>
          <ol className="loop">
            <li>
              <span className="loop-n">1</span>
              <strong>수집</strong>
              <span>실시간 도시데이터를 10분마다 모으고 행사 일정을 지켜봐요.</span>
            </li>
            <li>
              <span className="loop-n">2</span>
              <strong>예측 엔진</strong>
              <span>행사 종료 후 30~90분, 골목별로 몇 명이 지나갈지 계산해요. 숫자는 여기서만 나와요.</span>
            </li>
            <li>
              <span className="loop-n">3</span>
              <strong>상인 코치</strong>
              <span>예측 숫자를 그대로 인용해 "몇 시까지 열면 좋을지" 알려 드려요.</span>
            </li>
            <li>
              <span className="loop-n">4</span>
              <strong>분산 안내</strong>
              <span>역이 붐빌 때 골목을 지나는 길을 안내해요.</span>
            </li>
            <li>
              <span className="loop-n">5</span>
              <strong>측정 리포트</strong>
              <span>실제로 얼마나 번졌는지 재서 구청에 드리고, 예측 엔진을 고쳐요.</span>
            </li>
          </ol>
          <p className="loop-back">5에서 잰 결과가 다시 2로 돌아가요.</p>
        </div>
      </section>

      {/* 3. 상인이 보는 것 */}
      <section className="sec">
        <div className="container sec-grid">
          <div>
            <p className="sec-eyebrow">상인이 보는 것</p>
            <h2 className="sec-title">지도 대신, 한 문장.</h2>
            <p className="sec-lead">
              저녁 준비 중에 한 번 보면 되도록 만들었어요. 몇 시부터 늘어나는지, 내 가게 마감 시간에 맞춰 무엇을 하면 좋을지 하나만 보여 줍니다. 숫자를 누르면
              어디서 온 숫자인지 나와요.
            </p>
            <Link to="/m" className="btn btn-ghost">
              상인 화면 열기
            </Link>
          </div>
          <div className="mini-phone" aria-label="상인 화면 미리보기">
            <div className="mini-phone-screen">
              <p className="mini-phone-head">{site.alleys[0].name}</p>
              <Tonight alleyId={site.alleys[0].id} preview />
            </div>
          </div>
        </div>
      </section>

      {/* 4. 구청이 받는 것 */}
      <section className="sec sec-alt">
        <div className="container">
          <p className="sec-eyebrow">구청이 받는 것</p>
          <h2 className="sec-title">행사 하나마다 리포트 한 장.</h2>
          <p className="sec-lead narrow">
            행사 전후로 주변 골목 인원이 얼마나 달라졌는지, 다음 날 숫자로 받아 보세요. 상인은 무료로 쓰고, 리포트는 자치구가 받습니다.
          </p>
          {m && (
            <>
              <div className="kpi-row">
                <div className="card">
                  <p className="card-k">확산 반경 {isSample && <KindTag kind="sample" />}</p>
                  <p className="kpi-big num">{m.radius.radius === null ? '—' : `${nf.format(m.radius.radius)}m`}</p>
                </div>
                <div className="card">
                  <p className="card-k">가장 가까운 골목 최대 {isSample && <KindTag kind="sample" />}</p>
                  <p className="kpi-big num">{m.topAlley?.shown ?? '—'}</p>
                </div>
                <div className="card">
                  <p className="card-k">종료 후 머문 시간 {isSample && <KindTag kind="sample" />}</p>
                  <p className="kpi-big num">{dwellText(m.dwell)}</p>
                </div>
              </div>
              <Link to={`/r/${m.event.id}`} className="btn btn-primary">
                리포트 예시 보기
              </Link>
            </>
          )}
        </div>
      </section>

      {/* 5. 믿을 수 있는 이유 */}
      <section className="sec">
        <div className="container">
          <p className="sec-eyebrow">믿을 수 있는 이유</p>
          <h2 className="sec-title">{isSample ? '어떤 데이터로, 무엇을 확인하는지.' : '실제 데이터로, 숫자로 확인합니다.'}</h2>
          <div className="kpi-row">
            <div className="card card-alt">
              <p className="card-k">결합한 서울 열린데이터</p>
              <p className="kpi-big num">{datasets.length}종</p>
              <p className="caption">생활인구 · 실시간 도시데이터 · 문화행사 외</p>
            </div>
            <div className="card card-alt">
              <p className="card-k">직접 모은 실시간 데이터</p>
              <p className="kpi-big num">
                {days}일 · {nf.format(collectionFile.records)}건
              </p>
              <p className="caption">
                {collectionFile.places}곳 · {collectionFile.intervalMin}분 간격 {isSample && <KindTag kind="sample" />}
              </p>
            </div>
            <div className="card card-alt">
              <p className="card-k">기준 모델 대비 예측 오차</p>
              <p className="kpi-big num">{change === null ? '—' : signedPct(change)}</p>
              <p className="caption">
                지난 행사 {backtestFile.eventsEvaluated}건 백테스트 {isSample && <KindTag kind="sample" />}
              </p>
            </div>
          </div>
          <Link to="/data" className="btn btn-ghost">
            데이터와 검증 자세히 보기
          </Link>
        </div>
      </section>
    </div>
  );
}
