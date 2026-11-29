// 지난 행사 다시 보기 (F2): 동대문·DDP 실지형 지도 + 시간 막대 + 거리별 감소 + 골목 클릭 상세
import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { alleyById, eventsFile, isSample, latestPast, replaysFile, site, siteFile } from '../../data';
import { alleyPeak, bandSeries, peakSpillIndex, toMin } from '../../lib/analysis';
import type { EventInfo, Replay } from '../../data/types';
import { deltaLegend, md, nf, signedPct } from '../../lib/format';
import { GridMap } from '../../components/map/GridMap';
import { BandBars } from '../../components/charts/BandBars';
import { TimeSlider } from '../../components/TimeSlider';
import { KindTag } from '../../components/evidence/Evidence';

// PC에서는 왼쪽·오른쪽 패널과 아래 시간 막대를 피해 격자를 놓는다
const mapPadding = () =>
  window.innerWidth > 734
    ? { top: 24, right: window.innerWidth > 1024 ? 380 : 340, bottom: 196, left: window.innerWidth > 1024 ? 400 : 360 }
    : { top: 16, right: 16, bottom: 16, left: 16 };

// 처음 보여 줄 시각: 확산 최대 시각, 없으면 행사 종료 시각
function startIndex(replay: Replay, ev: EventInfo) {
  const i = peakSpillIndex(replay, siteFile.cells, siteFile.bands, ev);
  return i ?? Math.max(0, replay.times.indexOf(ev.end));
}

export function Replay() {
  const pastWithReplay = eventsFile.past.filter((e) => replaysFile.replays[e.id]);
  const [eventId, setEventId] = useState(latestPast && replaysFile.replays[latestPast.id] ? latestPast.id : pastWithReplay[0]?.id);
  const event = pastWithReplay.find((e) => e.id === eventId);
  const replay = eventId ? replaysFile.replays[eventId] : undefined;
  const [index, setIndex] = useState(() => (replay && event ? startIndex(replay, event) : 0));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 4>(1);
  const [selectedAlley, setSelectedAlley] = useState<string | null>(null);
  const [activeBandIdx, setActiveBandIdx] = useState<number | null>(null);
  const [showRings, setShowRings] = useState(true);
  const [showSubway, setShowSubway] = useState(true);
  const [showPaths, setShowPaths] = useState(true);

  // 행사를 바꾸면 그 행사의 확산 최대 시각으로
  const pickEvent = (id: string) => {
    const ev = pastWithReplay.find((e) => e.id === id)!;
    setEventId(id);
    setPlaying(false);
    setIndex(startIndex(replaysFile.replays[id], ev));
  };

  const values = useMemo(
    () => (replay ? Object.fromEntries(Object.entries(replay.deltaPct).map(([id, arr]) => [id, arr[index]])) : {}),
    [replay, index],
  );
  const bands = useMemo(() => (replay ? bandSeries(replay, siteFile.cells, siteFile.bands) : []), [replay]);
  const onChange = useCallback((i: number) => setIndex(i), []);
  if (!replay || !event) return <p className="container" style={{ padding: 48 }}>다시 볼 지난 행사 기록이 없어요.</p>;

  const rows = bands.map((b) => ({ label: b.band.label, value: b.values[index] }));
  const highlightBand = activeBandIdx !== null ? bands[activeBandIdx]?.band ?? null : null;

  // 빠른 시점 점프
  const jumpOffset = (offsetMin: number) => {
    const target = toMin(event.end) + offsetMin;
    const found = replay.times.findIndex((t) => toMin(t) >= target);
    if (found >= 0) {
      setPlaying(false);
      setIndex(found);
    }
  };
  const peakIdx = peakSpillIndex(replay, siteFile.cells, siteFile.bands, event);
  const alley = selectedAlley ? alleyById(selectedAlley) : null;
  const alleyNow = alley ? values[alley.cellId] ?? 0 : null;
  const alleyMax = alley ? alleyPeak(replay, alley.cellId, event) : null;

  return (
    <section className="replay">
      <div className="replay-map">
        <GridMap
          cells={siteFile.cells}
          cellSizeM={site.cellSizeM}
          values={values}
          venue={site.venue}
          stations={site.stations}
          alleys={site.alleys}
          selectedAlley={selectedAlley}
          highlightBand={highlightBand}
          showRings={showRings}
          showSubway={showSubway}
          displayMode={showPaths ? 'grid' : 'heat'}
          onSelectAlley={(id) => setSelectedAlley((prev) => (prev === id ? null : id))}
          padding={mapPadding()}
        />

        {/* 좌측 상단: 행사 고르기 & 시점 빠른 이동 */}
        <div className="panel panel-event">
          <p className="eyebrow">지난 행사 다시 보기 {isSample && <KindTag kind="sample" />}</p>
          <h1 className="panel-title">행사가 끝나면 사람들은 어디로 갈까요</h1>
          <div className="seg seg-night" role="group" aria-label="행사 고르기">
            {pastWithReplay.map((e) => (
              <button key={e.id} type="button" aria-pressed={e.id === eventId} onClick={() => pickEvent(e.id)}>
                {e.name}
              </button>
            ))}
          </div>
          <p className="panel-meta">
            {md(event.date)}({event.weekday}) {event.start}~{event.end} · {site.name}
          </p>
          <div className="quick-jumps" role="group" aria-label="핵심 시점 이동">
            <button type="button" onClick={() => jumpOffset(-20)}>
              종료 전
            </button>
            <button type="button" onClick={() => jumpOffset(0)}>
              종료 {event.end}
            </button>
            {peakIdx !== null && (
              <button
                type="button"
                className={index === peakIdx ? 'active' : ''}
                onClick={() => {
                  setPlaying(false);
                  setIndex(peakIdx);
                }}
              >
                확산 최대
              </button>
            )}
            <button type="button" onClick={() => jumpOffset(60)}>
              +60분
            </button>
          </div>
          <div className="layer-toggles" role="group" aria-label="지도 보조 층">
            <button type="button" aria-pressed={showRings} onClick={() => setShowRings((v) => !v)}>
              거리 원
            </button>
            <button type="button" aria-pressed={showSubway} onClick={() => setShowSubway((v) => !v)}>
              지하철
            </button>
            <button type="button" aria-pressed={showPaths} onClick={() => setShowPaths((v) => !v)}>
              골목 동선
            </button>
          </div>
        </div>

        {/* 우측 상단: 거리별 감소 + 선택 골목 상세 */}
        <div className="panel panel-decay">
          <p className="eyebrow">행사장에서 멀어질수록 ({replay.times[index]})</p>
          <h2 className="panel-sub">평소 같은 요일·시간대 대비 인원</h2>
          <BandBars rows={rows} dark max={150} activeIndex={activeBandIdx} onHoverIndex={setActiveBandIdx} />
          <p className="panel-note">
            거리 띠에 마우스를 올리면 해당 반경 격자가 강조됩니다. <KindTag kind={isSample ? 'sample' : 'measured'} />
          </p>

          {alley ? (
            <div className="alley-focus">
              <div className="af-head">
                <strong>{alley.name}</strong>
                <button type="button" className="af-close" onClick={() => setSelectedAlley(null)} aria-label="선택 닫기">
                  닫기
                </button>
              </div>
              <p className="panel-meta">DDP에서 {nf.format(alley.distanceM)}m · 격자 {alley.cellId}</p>
              <div className="af-nums">
                <div>
                  <span>현재 {replay.times[index]}</span>
                  <strong className="num">{signedPct(alleyNow ?? 0)}</strong>
                </div>
                <div>
                  <span>종료 후 최대</span>
                  <strong className="num">{alleyMax ? `${signedPct(alleyMax.value)} (${alleyMax.time})` : '—'}</strong>
                </div>
              </div>
              <Link to={`/m?alley=${alley.id}`} className="af-link">
                이 골목 상인 화면으로 보기 ›
              </Link>
            </div>
          ) : (
            <p className="panel-tip">지도 위 노란 골목 배지를 누르면 골목별 상세 수치를 바로 봅니다.</p>
          )}

          <Link to={`/r/${eventId}`} className="btn btn-primary btn-sm">
            이 행사 리포트 보기
          </Link>
        </div>

        <div className="panel panel-legend" aria-label="지도 색 설명">
          {deltaLegend.map((l) => (
            <span key={l.label}>
              <i style={{ background: l.color }} />
              {l.label}
            </span>
          ))}
        </div>

        <div className="panel panel-time">
          <TimeSlider
            times={replay.times}
            index={index}
            onChange={onChange}
            playing={playing}
            onPlayingChange={setPlaying}
            endTime={event.end}
            speed={speed}
            onSpeedChange={setSpeed}
          />
        </div>
      </div>
    </section>
  );
}
