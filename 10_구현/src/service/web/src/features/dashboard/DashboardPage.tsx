// 통합 야간경제 Apple Bento 대시보드: 좌측 사이드바 탭(관제 지도 / AI 에이전트 팀 / 상인 예보·코치 / 역 혼잡·우회 / 보상 시뮬레이터) 통합
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { alleyById, eventsFile, forecastFile, isSample, latestPast, replaysFile, site, siteFile } from '../../data';
import { bandSeries, peakSpillIndex, toMin } from '../../lib/analysis';
import {
  checkBackendHealth,
  computeDetourInfo,
  fetchSeoulLive,
  formatBackendBadge,
  OFFLINE_BACKEND,
  runAgentPipeline,
  type AgentEvent,
  type BackendStatus,
  type SeoulLiveSnapshot,
} from '../../lib/agentApi';
import { deltaLegend, md, nf, signedPct } from '../../lib/format';
import {
  BASEMAP_OPTIONS,
  defaultBasemap,
  getVworldKey,
  saveVworldKey,
  type BasemapId,
} from '../../components/map/basemaps';
import { GridMap } from '../../components/map/GridMap';
import { BandBars } from '../../components/charts/BandBars';
import { TimeSlider } from '../../components/TimeSlider';
import { KindTag } from '../../components/evidence/Evidence';
import { dwellText, eventMetrics } from '../report/metrics';
import { INITIAL_STEPS, type AgentStepState } from './AgentPanel';
import { AgentOrgView } from './AgentOrgView';
import { CitizenGuideView } from './CitizenGuideView';
import { MerchantDrawer } from './MerchantDrawer';
import { ForecastDrawer } from './ForecastDrawer';
import { WhatIfDrawer } from './WhatIfDrawer';
import './dashboard.css';

type ViewTab = 'map' | 'agents' | 'coach' | 'citizen' | 'forecast' | 'whatif';

const TAB_TITLE: Record<ViewTab, { title: string; desc: string }> = {
  map: { title: '야간 관제 지도', desc: '행사 종료 전후 250m 격자 인원 확산과 주변 골목 유입을 한눈에 봅니다.' },
  agents: { title: 'AI 에이전트 팀', desc: '수집·예측·상인 코치·분산 안내·측정 리포트 5단계 파이프라인과 숫자 환각 검사 게이트를 확인합니다.' },
  coach: { title: '상인 예보 · 손익 · 코치', desc: '내 가게 마감 시각·객단가·인건비 기준으로 연장 영업 순이익을 계산하고 시민 지도에 바로 공개합니다.' },
  citizen: { title: '시민 야간 가이드 · 밤패스', desc: '혼잡한 역 대신 5분 골목 우회 경로와 지금 연장 영업 중인 가게·2,000원 밤패스를 바로 확인합니다.' },
  forecast: { title: '역 혼잡 · 우회 분산', desc: '다가오는 행사 종료 직후 역 출구 혼잡을 예측하고 골목 우회 안내를 준비합니다.' },
  whatif: { title: '보상 시뮬레이터', desc: '골목 방문 인증 할인 보상에 따른 추가 손님과 예산 대비 소비 효과를 비교합니다.' },
};

export function DashboardPage() {
  const [params, setParams] = useSearchParams();
  const rawTab = params.get('tab') as ViewTab | null;
  const tab: ViewTab = rawTab && ['map', 'agents', 'coach', 'citizen', 'forecast', 'whatif'].includes(rawTab) ? rawTab : 'map';

  const switchTab = (next: ViewTab) => {
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next === 'map') p.delete('tab');
        else p.set('tab', next);
        return p;
      },
      { replace: true },
    );
    if (next === 'forecast') setShowDetour(true);
  };

  // 행사·시간 상태
  const pastWithReplay = eventsFile.past.filter((e) => replaysFile.replays[e.id]);
  const [eventId, setEventId] = useState(latestPast && replaysFile.replays[latestPast.id] ? latestPast.id : pastWithReplay[0]?.id ?? '');
  const event = pastWithReplay.find((e) => e.id === eventId) ?? pastWithReplay[0];
  const replay = event ? replaysFile.replays[event.id] : undefined;
  const metrics = useMemo(() => (event ? eventMetrics(event.id) : null), [event]);

  const startIndex = useCallback(
    (evId: string) => {
      const ev = pastWithReplay.find((x) => x.id === evId);
      const rep = replaysFile.replays[evId];
      if (!ev || !rep) return 0;
      return peakSpillIndex(rep, siteFile.cells, siteFile.bands, ev) ?? Math.max(0, rep.times.indexOf(ev.end));
    },
    [pastWithReplay],
  );

  const [index, setIndex] = useState(() => (event ? startIndex(event.id) : 0));
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 4>(1);

  // 선택 골목·마감 시각·거리 띠 강조
  const [alleyId, setAlleyId] = useState(site.alleys[0].id);
  const [usualClose, setUsualClose] = useState(forecastFile.assumptions.usualClose);
  const [activeBandIdx, setActiveBandIdx] = useState<number | null>(null);

  // 지도 배경(OpenFreeMap / 한국 VWorld / 오프라인 벡터) 및 깔끔한 단일 설정 팝오버 상태
  const [vworldKey, setVworldKey] = useState(() => getVworldKey());
  const [keyDraft, setKeyDraft] = useState(() => getVworldKey());
  const [showMapOpts, setShowMapOpts] = useState(false);
  const [basemap, setBasemap] = useState<BasemapId>(() => defaultBasemap());
  const [displayMode, setDisplayMode] = useState<'heat' | 'grid'>('heat');
  const [showRings, setShowRings] = useState(true);
  const [showSubway, setShowSubway] = useState(false);
  const [showDetour, setShowDetour] = useState(false);

  // 백엔드 & 5단계 멀티 에이전트 실행 상태 + 서울시 Open API 실시간 스냅샷
  const [backend, setBackend] = useState<BackendStatus>(OFFLINE_BACKEND);
  const [seoulLive, setSeoulLive] = useState<SeoulLiveSnapshot | null>(null);
  const [steps, setSteps] = useState<AgentStepState[]>(INITIAL_STEPS);
  const [running, setRunning] = useState(false);
  const stopRef = useRef<(() => void) | null>(null);

  const triggerPipeline = useCallback(
    (targetEventId: string, targetAlleyId: string, targetClose: string, useBackend: boolean) => {
      stopRef.current?.();
      setSteps(INITIAL_STEPS.map((s) => ({ ...s, status: 'idle' })));
      setRunning(true);

      const applyEvent = (ev: AgentEvent) => {
        if (ev.type === 'agent_start' && ev.agentId) {
          setSteps((prev) => prev.map((s) => (s.id === ev.agentId ? { ...s, status: 'running' } : s)));
        } else if (ev.type === 'tool_call' && ev.agentId) {
          setSteps((prev) => prev.map((s) => (s.id === ev.agentId ? { ...s, tool: ev.tool, args: ev.args } : s)));
        } else if (ev.type === 'tool_result' && ev.agentId) {
          setSteps((prev) => prev.map((s) => (s.id === ev.agentId ? { ...s, elapsedMs: ev.elapsedMs } : s)));
        } else if (ev.type === 'guard_check' && ev.agentId) {
          setSteps((prev) => prev.map((s) => (s.id === ev.agentId ? { ...s, guard: ev.guard } : s)));
        } else if (ev.type === 'agent_done' && ev.agentId) {
          setSteps((prev) =>
            prev.map((s) => (s.id === ev.agentId ? { ...s, status: 'done', summary: ev.summary, guard: ev.guard ?? s.guard } : s)),
          );
        } else if (ev.type === 'pipeline_complete') {
          setRunning(false);
        }
      };

      stopRef.current = runAgentPipeline(
        { eventId: targetEventId, alleyId: targetAlleyId, usualClose: targetClose, useBackend },
        applyEvent,
      );
    },
    [],
  );

  useEffect(() => {
    let alive = true;
    checkBackendHealth().then((st) => {
      if (!alive) return;
      setBackend(st);
      if (event) triggerPipeline(event.id, alleyId, usualClose, st.connected);
      if (st.connected) {
        fetchSeoulLive().then((snap) => {
          if (alive) setSeoulLive(snap);
        });
      }
    });
    const onModelChanged = (e: Event) => {
      const detail = (e as CustomEvent<BackendStatus>).detail;
      if (detail) setBackend(detail);
    };
    window.addEventListener('night-alley-backend-update', onModelChanged);
    return () => {
      alive = false;
      window.removeEventListener('night-alley-backend-update', onModelChanged);
      stopRef.current?.();
    };
  }, []);

  const pickEvent = (id: string) => {
    setEventId(id);
    setPlaying(false);
    setIndex(startIndex(id));
    triggerPipeline(id, alleyId, usualClose, backend.connected);
  };

  const pickAlley = (id: string | null) => {
    if (!id) return;
    setAlleyId(id);
    triggerPipeline(event?.id ?? 'ev-a', id, usualClose, backend.connected);
  };

  const applyVworldKey = () => {
    saveVworldKey(keyDraft);
    const trimmed = keyDraft.trim();
    setVworldKey(trimmed);
    if (trimmed) setBasemap('vworld-midnight');
  };

  const pickBasemap = (id: BasemapId) => {
    const opt = BASEMAP_OPTIONS.find((b) => b.id === id);
    if (opt?.needsVworldKey && !vworldKey) {
      setShowMapOpts(true);
      return;
    }
    setBasemap(id);
  };

  const values = useMemo(
    () => (replay ? Object.fromEntries(Object.entries(replay.deltaPct).map(([id, arr]) => [id, arr[index]])) : {}),
    [replay, index],
  );
  const bands = useMemo(() => (replay ? bandSeries(replay, siteFile.cells, siteFile.bands) : []), [replay]);
  const bandRows = bands.map((b) => ({ label: b.band.label, value: b.values[index] }));
  const innerBandVal = bands.find((b) => b.band.min === 0)?.values[index] ?? 0;
  const alleyBandVal = bands.find((b) => b.band.min === 500)?.values[index] ?? 0;
  const highlightBand = activeBandIdx !== null ? bands[activeBandIdx]?.band ?? null : null;
  const detourInfo = useMemo(() => computeDetourInfo(), []);
  const peakIdx = replay && event ? peakSpillIndex(replay, siteFile.cells, siteFile.bands, event) : null;
  const coachStep = steps.find((s) => s.id === 'coach');
  const detourStep = steps.find((s) => s.id === 'detour');

  const jumpOffset = (offsetMin: number) => {
    if (!replay || !event) return;
    const target = toMin(event.end) + offsetMin;
    const found = replay.times.findIndex((t) => toMin(t) >= target);
    if (found >= 0) {
      setPlaying(false);
      setIndex(found);
    }
  };

  if (!event || !replay) {
    return <p className="container" style={{ padding: 48 }}>표시할 행사 데이터가 없습니다.</p>;
  }

  const activeAlley = alleyById(alleyId) ?? site.alleys[0];
  const head = TAB_TITLE[tab];

  return (
    <div className="bento-page">
      {/* 상단 Apple / Linear 헤더 바 */}
      <header className="bp-header">
        <div>
          <p className="bp-crumb">
            <span>{site.name}</span>
            <span aria-hidden="true">›</span>
            <span>{head.title}</span>
            {isSample && <KindTag kind="sample" />}
          </p>
          <h1 className="bp-title">{head.title}</h1>
          <p className="bp-desc">{head.desc}</p>
        </div>

        <div className="bp-actions">
          <div className="seg" role="group" aria-label="분석 행사 선택">
            {pastWithReplay.map((e) => (
              <button key={e.id} type="button" aria-pressed={e.id === event.id} onClick={() => pickEvent(e.id)}>
                {e.name}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              switchTab('agents');
              triggerPipeline(event.id, alleyId, usualClose, backend.connected);
            }}
            disabled={running}
          >
            {running ? '에이전트 실행 중…' : 'AI 에이전트 실행'}
          </button>
        </div>
      </header>

      {/* 탭 1: 야간 관제 지도 (Apple Bento Grid) */}
      {tab === 'map' && (
        <div className="bento-stack">
          {/* 서울시 열린데이터광장 실시간 실측 라이브 배너 (연결 시 표시) */}
          {seoulLive?.connected && seoulLive.citydata && (
            <section className="seoul-live-strip" aria-label="서울시 실시간 도시데이터 실측">
              <span className="sl-dot" aria-hidden="true" />
              <strong>
                실측 · {seoulLive.citydata.areaName} ({seoulLive.citydata.ppltnTime})
              </strong>
              <span>
                혼잡도 <b>{seoulLive.citydata.congestLevel}</b>
                {seoulLive.citydata.ppltnMin != null && seoulLive.citydata.ppltnMax != null
                  ? ` · 추정 ${nf.format(seoulLive.citydata.ppltnMin)}~${nf.format(seoulLive.citydata.ppltnMax)}명`
                  : ''}
                {seoulLive.citydata.nonResidentPct != null ? ` (방문객 ${seoulLive.citydata.nonResidentPct}%)` : ''}
                {seoulLive.citydata.temp ? ` · ${seoulLive.citydata.temp}°C` : ''}
                {seoulLive.citydata.ddpEvents?.length ? ` · DDP 진행 중: ${seoulLive.citydata.ddpEvents[0].title}` : ''}
                {seoulLive.bikes.length > 0
                  ? ` · 인근 따릉이 ${nf.format(seoulLive.bikes.reduce((a, b) => a + b.bikesAvailable, 0))}대`
                  : ''}
              </span>
            </section>
          )}

          {/* 상단 4 KPI Bento 타일 (하나은행 · Apple HIG 스타일) */}
          <section className="kpi-strip" aria-label="행사 핵심 지표">
            <div className="bento-card kpi-tile">
              <span className="kt-label">확산 반경</span>
              <strong className="kt-val num">{metrics?.radius.radius != null ? `${nf.format(metrics.radius.radius)}m` : '—'}</strong>
              <span className="kt-sub">
                {metrics?.radius.atTime ?? replay.times[index]} 기준 · +{metrics?.radius.thresholdPct ?? 10}% 이상
              </span>
            </div>
            <div className="bento-card kpi-tile">
              <span className="kt-label">최대 유입 골목</span>
              <strong className="kt-val num accent">{metrics?.topAlley?.shown ?? '—'}</strong>
              <span className="kt-sub">
                {metrics?.topAlley ? `${metrics.topAlley.name} (${nf.format(metrics.topAlley.distanceM)}m)` : '—'}
              </span>
            </div>
            <div className="bento-card kpi-tile">
              <span className="kt-label">종료 후 머문 시간</span>
              <strong className="kt-val num">{dwellText(metrics?.dwell ?? null)}</strong>
              <span className="kt-sub">
                {md(event.date)}({event.weekday}) {event.start}~{event.end}
              </span>
            </div>
            <button type="button" className="bento-card kpi-tile kpi-click" onClick={() => switchTab('agents')}>
              <span className="kt-label">AI 숫자 검증 게이트</span>
              <strong className="kt-val num ok">
                {coachStep?.guard ? `${coachStep.guard.passed}/${coachStep.guard.total} 통과` : '대기 중'}
              </strong>
              <span className="kt-sub">5개 에이전트 실행 구조 보기 ›</span>
            </button>
          </section>

          {/* 2단 Bento 메인: 좌측 대형 야간 지도 카드 + 우측 동기화 분석 카드 3장 */}
          <div className="map-bento">
            <section className="map-card" aria-label="동대문·DDP 야간 지도">
              <GridMap
                cells={siteFile.cells}
                cellSizeM={site.cellSizeM}
                values={values}
                venue={site.venue}
                stations={site.stations}
                alleys={site.alleys}
                basemap={basemap}
                vworldKey={vworldKey}
                detour={detourInfo ? { alley: detourInfo.alley, congestedStation: detourInfo.station, altStation: detourInfo.altStation } : null}
                highlightStations={showDetour && detourInfo ? [detourInfo.station.id] : []}
                selectedAlley={alleyId}
                highlightBand={highlightBand}
                displayMode={displayMode}
                showRings={showRings}
                showSubway={showSubway}
                showDetour={showDetour}
                onSelectAlley={pickAlley}
                padding={{ top: 56, right: 44, bottom: 162, left: 44 }}
              />

              {/* Apple Maps 스타일 미니멀 단일 제어 버튼 + 우회 경로 토글 */}
              <div className="mc-top">
                <div className="mc-bar">
                  <button
                    type="button"
                    aria-expanded={showMapOpts}
                    aria-pressed={showMapOpts}
                    onClick={() => setShowMapOpts((v) => !v)}
                  >
                    지도 설정 · {BASEMAP_OPTIONS.find((b) => b.id === basemap)?.label ?? '야간 지도'} {showMapOpts ? '▴' : '▾'}
                  </button>
                  <button type="button" aria-pressed={showDetour} onClick={() => setShowDetour((v) => !v)}>
                    {showDetour ? '우회 경로 켬' : '우회 경로'}
                  </button>
                </div>
              </div>

              {showMapOpts && (
                <div className="mc-key-pop">
                  <div className="mco-sec">
                    <span className="mco-lbl">확산 표현 방식</span>
                    <div className="mco-chips">
                      <button type="button" aria-pressed={displayMode === 'heat'} onClick={() => setDisplayMode('heat')}>
                        부드러운 열지도 (추천)
                      </button>
                      <button type="button" aria-pressed={displayMode === 'grid'} onClick={() => setDisplayMode('grid')}>
                        원본 250m 격자
                      </button>
                    </div>
                    <p className="mco-note">
                      서울 생활인구(OA-23016)는 개인정보 보호상 250m 단위로 제공되며, 기본 열지도는 격자 중심값의 연속 확산을 시각화합니다.
                    </p>
                  </div>

                  <div className="mco-sec">
                    <span className="mco-lbl">배경 지도</span>
                    <div className="mco-chips">
                      {BASEMAP_OPTIONS.map((b) => {
                        const locked = b.needsVworldKey && !vworldKey;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            aria-pressed={basemap === b.id}
                            className={locked ? 'locked' : ''}
                            onClick={() => pickBasemap(b.id)}
                          >
                            {b.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="mco-sec">
                    <span className="mco-lbl">보조 표시</span>
                    <div className="mco-chips">
                      <button type="button" aria-pressed={showRings} onClick={() => setShowRings((v) => !v)}>
                        거리 반경 (250m~1km)
                      </button>
                      <button type="button" aria-pressed={showSubway} onClick={() => setShowSubway((v) => !v)}>
                        지하철 노선
                      </button>
                    </div>
                  </div>

                  <div className="mco-sec">
                    <label htmlFor="vworld-key-input" className="mco-lbl">
                      브이월드(VWorld) 한국 지도 API 키 (선택)
                    </label>
                    <div className="mc-key-row">
                      <input
                        id="vworld-key-input"
                        value={keyDraft}
                        onChange={(e) => setKeyDraft(e.target.value)}
                        placeholder="발급받은 VWorld 키 입력"
                      />
                      <button type="button" className="btn btn-primary btn-sm" onClick={applyVworldKey}>
                        적용
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 하단 플로팅 타임라인 캡슐 + 한눈에 읽히는 지도 해석 배너 */}
              <div className="mc-bottom">
                <div className="mc-story" role="status">
                  <span className="mc-story-tag">{replay.times[index]} 지도 해석</span>
                  <p>
                    행사장 앞(0~250m)은 평소보다 <strong className="num warm">{signedPct(innerBandVal)}</strong> 몰려 있지만, 도보 7분 거리 골목(500~750m)은{' '}
                    <strong className="num">{signedPct(alleyBandVal)}</strong>에 그쳐 인파가 골목까지 이어지지 않는 모습입니다.
                  </p>
                </div>
                <div className="mc-bottom-top">
                  <div className="mc-legend" aria-label="증감 색상 범례">
                    {deltaLegend.map((l) => (
                      <span key={l.label}>
                        <i style={{ background: l.color }} />
                        {l.label}
                      </span>
                    ))}
                  </div>
                  <div className="mc-jumps" role="group" aria-label="핵심 시점 이동">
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
                </div>
                <TimeSlider
                  times={replay.times}
                  index={index}
                  onChange={setIndex}
                  playing={playing}
                  onPlayingChange={setPlaying}
                  endTime={event.end}
                  speed={speed}
                  onSpeedChange={setSpeed}
                />
              </div>
            </section>

            {/* 우측 동기화 Apple Bento 스택 */}
            <aside className="map-side">
              {/* 1. AI 에이전트 네이티브 인사이트 브리핑 */}
              <div className="bento-card insight-card">
                <div className="bc-head">
                  <div>
                    <p className="ic-eyebrow">AI 에이전트 요약 · {activeAlley.name}</p>
                    <h2>오늘 밤 권장 행동</h2>
                  </div>
                  <button type="button" className="linklike small" onClick={() => switchTab('agents')}>
                    구조도 ›
                  </button>
                </div>
                <p className="ic-body">{coachStep?.summary ?? '5단계 에이전트가 골목 유입을 계산하고 있습니다…'}</p>
                {detourStep?.summary && <p className="ic-sub">{detourStep.summary}</p>}
                <div className="ic-foot">
                  <button type="button" className="btn btn-quiet btn-sm" onClick={() => switchTab('coach')}>
                    상인 코치 열기
                  </button>
                  <Link to={`/r/${event.id}`} className="btn btn-ghost btn-sm">
                    A4 리포트 ›
                  </Link>
                </div>
              </div>

              {/* 2. 주변 골목 실시간 목록 */}
              <div className="bento-card">
                <div className="bc-head">
                  <h2>주변 골목 ({replay.times[index]})</h2>
                  <span className="caption">선택 시 지도 연동</span>
                </div>
                <ul className="b-alley-list">
                  {site.alleys.map((a) => {
                    const v = values[a.cellId] ?? 0;
                    const active = a.id === alleyId;
                    return (
                      <li key={a.id}>
                        <button type="button" className={`b-alley-btn ${active ? 'active' : ''}`} onClick={() => pickAlley(a.id)}>
                          <div>
                            <strong>{a.name}</strong>
                            <span>DDP에서 {nf.format(a.distanceM)}m</span>
                          </div>
                          <span className={`b-alley-val num ${v >= 20 ? 'up' : ''}`}>{signedPct(v)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              {/* 3. 거리별 감소 (라이트 Apple 카드) */}
              <div className="bento-card">
                <div className="bc-head">
                  <h2>거리별 감소 ({replay.times[index]})</h2>
                  <span className="caption">올리면 반경 강조</span>
                </div>
                <BandBars rows={bandRows} max={150} activeIndex={activeBandIdx} onHoverIndex={setActiveBandIdx} />
              </div>
            </aside>
          </div>
        </div>
      )}

      {/* 탭 2: AI 에이전트 팀 (CAP2ALL 조직도 + 실행 기록) */}
      {tab === 'agents' && (
        <AgentOrgView
          steps={steps}
          running={running}
          backendLabel={formatBackendBadge(backend)}
          alleyName={activeAlley.name}
          usualClose={usualClose}
          reportEventId={event.id}
          onRun={() => triggerPipeline(event.id, alleyId, usualClose, backend.connected)}
          onOpenTab={(t) => switchTab(t)}
        />
      )}

      {/* 탭 3: 상인 예보·손익·코치 */}
      {tab === 'coach' && (
        <div className="sub-bento">
          <div className="bento-card sub-alley-bar">
            <span className="caption">분석 골목 선택</span>
            <div className="seg wrap" role="group" aria-label="골목 선택">
              {site.alleys.map((a) => (
                <button key={a.id} type="button" aria-pressed={a.id === alleyId} onClick={() => pickAlley(a.id)}>
                  {a.name}
                </button>
              ))}
            </div>
          </div>
          <div className="two-col-bento">
            <MerchantDrawer
              key={`${alleyId}-${usualClose}`}
              alleyId={alleyId}
              usualClose={usualClose}
              backendConnected={backend.connected}
              onChangeClose={(c) => {
                setUsualClose(c);
                triggerPipeline(event.id, alleyId, c, backend.connected);
              }}
              onOpenCitizen={() => switchTab('citizen')}
            />
          </div>
        </div>
      )}

      {/* 탭 3-2: 시민 야간 가이드 · 밤패스 */}
      {tab === 'citizen' && (
        <CitizenGuideView
          alleyId={alleyId}
          values={values}
          basemap={basemap}
          vworldKey={vworldKey}
          displayMode={displayMode}
          onSelectAlley={pickAlley}
          onOpenCoach={() => switchTab('coach')}
        />
      )}

      {/* 탭 4: 역 혼잡·우회 */}
      {tab === 'forecast' && (
        <div className="two-col-bento">
          <ForecastDrawer
            alleyId={alleyId}
            showDetour={showDetour}
            onSelectAlley={pickAlley}
            onToggleDetour={() => setShowDetour((v) => !v)}
          />
          <section className="map-card compact-map" aria-label="우회 경로 지도">
            <GridMap
              cells={siteFile.cells}
              cellSizeM={site.cellSizeM}
              values={values}
              venue={site.venue}
              stations={site.stations}
              alleys={site.alleys}
              basemap={basemap}
              vworldKey={vworldKey}
              detour={detourInfo ? { alley: detourInfo.alley, congestedStation: detourInfo.station, altStation: detourInfo.altStation } : null}
              highlightStations={detourInfo ? [detourInfo.station.id] : []}
              selectedAlley={alleyId}
              displayMode={displayMode}
              showRings
              showSubway={false}
              showDetour
              onSelectAlley={pickAlley}
              padding={{ top: 32, right: 32, bottom: 32, left: 32 }}
            />
          </section>
        </div>
      )}

      {/* 탭 5: 보상 시뮬레이터 */}
      {tab === 'whatif' && (
        <div className="two-col-bento">
          <WhatIfDrawer alleyId={alleyId} onSelectAlley={pickAlley} />
        </div>
      )}
    </div>
  );
}
