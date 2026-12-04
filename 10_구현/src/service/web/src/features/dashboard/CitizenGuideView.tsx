// 시민·외국인 체감 핵심 화면: 혼잡 역 대기 vs 골목 우회 비교 + 상인 연장 확정 연동 열린 가게 + 원클릭 밤패스 할인 + KR/EN 전환
import { useEffect, useMemo, useState } from 'react';
import { alleyById, eventsFile, site, siteFile } from '../../data';
import {
  computeDetourInfo,
  fetchSeoulLive,
  loadCommitments,
  type MerchantCommitment,
  type SeoulLiveSnapshot,
} from '../../lib/agentApi';
import { nf, signedPct, walkMin } from '../../lib/format';
import { GridMap } from '../../components/map/GridMap';
import type { BasemapId } from '../../components/map/basemaps';
import { KindTag } from '../../components/evidence/Evidence';
import { PledgeSection } from './PledgeSection';

interface SampleSpot {
  id: string;
  alleyId: string;
  nameKr: string;
  nameEn: string;
  categoryKr: string;
  categoryEn: string;
  openUntil: string;
  nightPass: boolean;
  tags: string[];
  noteKr: string;
  noteEn: string;
  isLiveMerchant?: boolean;
}

const SAMPLE_SPOTS: SampleSpot[] = [
  {
    id: 'sp-1',
    alleyId: 'al-gwanghui',
    nameKr: '광희문 심야 라운지 카페',
    nameEn: 'Gwanghuimun Late-Night Cafe',
    categoryKr: '조용한 카페',
    categoryEn: 'Quiet Cafe',
    openUntil: '23:30',
    nightPass: true,
    tags: ['조용한 카페', '혼밥·1인', '외국어 메뉴(EN)', '심야 23시+'],
    noteKr: 'DDP에서 도보 5분 · 신당역 우회길 초입, 1인 콘센트 좌석',
    noteEn: '5 min from DDP · On Sindang Stn detour, quiet solo seats',
  },
  {
    id: 'sp-2',
    alleyId: 'al-gwanghui',
    nameKr: '중앙아시아 골목 양꼬치·국수',
    nameEn: 'Gwanghui Alley Skewers & Noodles',
    categoryKr: '로컬 식당',
    categoryEn: 'Local Dining',
    openUntil: '24:00',
    nightPass: true,
    tags: ['외국어 메뉴(EN)', '심야 23시+', '혼밥·1인'],
    noteKr: '광희동 대표 야간 식도락 · 영문/러시아어 메뉴 완비',
    noteEn: 'Signature Gwanghui night food · English menu available',
  },
  {
    id: 'sp-3',
    alleyId: 'al-sindang',
    nameKr: '신당동 즉석 떡볶이 야간집',
    nameEn: 'Sindang Night Tteokbokki',
    categoryKr: '분식·야식',
    categoryEn: 'Street Food',
    openUntil: '23:30',
    nightPass: true,
    tags: ['심야 23시+', '외국어 메뉴(EN)'],
    noteKr: '신당역 2·6호선 도보 2분 · 행사 후 출출할 때 빠른 식사',
    noteEn: '2 min to Sindang Stn (Line 2/6) · Quick late-night meal',
  },
  {
    id: 'sp-4',
    alleyId: 'al-jangchung',
    nameKr: '장충동 한옥 티하우스',
    nameEn: 'Jangchung Hanok Tea House',
    categoryKr: '조용한 카페',
    categoryEn: 'Tea House',
    openUntil: '23:00',
    nightPass: false,
    tags: ['조용한 카페', '혼밥·1인', '심야 23시+'],
    noteKr: '따릉이 3분 거리 · 주거지 인접 저소음 상생 매장',
    noteEn: '3 min by Ttareungi bike · Quiet night-coexistence spot',
  },
  {
    id: 'sp-5',
    alleyId: 'al-changsin',
    nameKr: '창신 골목 매운족발·국밥',
    nameEn: 'Changsin Alley Jokbal & Soup',
    categoryKr: '호프·야식',
    categoryEn: 'Local Pub',
    openUntil: '23:30',
    nightPass: true,
    tags: ['혼밥·1인', '심야 23시+'],
    noteKr: '동대문역 1·4호선 인근 · 심야버스 N16 정류장 3분',
    noteEn: 'Near Dongdaemun Stn (Line 1/4) · 3 min to N16 night bus',
  },
];

const FILTERS = ['전체', '연장 확정만', '혼밥·1인', '외국어 메뉴(EN)', '심야 23시+', '조용한 카페'] as const;

interface Props {
  alleyId: string;
  values: Record<string, number>;
  basemap: BasemapId;
  vworldKey: string;
  displayMode: 'heat' | 'grid';
  onSelectAlley: (id: string | null) => void;
  onOpenCoach: () => void;
}

export function CitizenGuideView({
  alleyId,
  values,
  basemap,
  vworldKey,
  displayMode,
  onSelectAlley,
  onOpenCoach,
}: Props) {
  const [lang, setLang] = useState<'kr' | 'en'>('kr');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('전체');
  const [commitments, setCommitments] = useState<MerchantCommitment[]>([]);
  const [seoulLive, setSeoulLive] = useState<SeoulLiveSnapshot | null>(null);
  const [issuedPass, setIssuedPass] = useState<{ storeName: string; code: string; openUntil: string } | null>(null);

  const detour = computeDetourInfo();
  const up = eventsFile.upcoming;

  useEffect(() => {
    let alive = true;
    loadCommitments().then((items) => {
      if (alive) setCommitments(items);
    });
    fetchSeoulLive().then((snap) => {
      if (alive) setSeoulLive(snap);
    });
    const onUpdate = (e: Event) => {
      const next = (e as CustomEvent<MerchantCommitment[]>).detail;
      if (Array.isArray(next)) setCommitments(next);
    };
    window.addEventListener('night-alley-commitments-update', onUpdate);
    // 다른 기기(심사위원 휴대폰 ↔ 상인 화면)에서 확정된 연장도 3초마다 반영
    const poll = window.setInterval(() => loadCommitments().then((items) => alive && setCommitments(items)), 3000);
    return () => {
      alive = false;
      window.clearInterval(poll);
      window.removeEventListener('night-alley-commitments-update', onUpdate);
    };
  }, []);

  // 같은 행사의 확정 가게를 예시 가게 위에 표시한다.
  const allSpots = useMemo<SampleSpot[]>(() => {
    const eventCommitments = commitments.filter((c) => !c.eventId || c.eventId === up.id);
    const liveSpots: SampleSpot[] = eventCommitments.map((c) => {
      const al = alleyById(c.alleyId);
      const confirmedAtKr = c.confirmedAt ? `${c.confirmedAt}에 ` : '';
      const confirmedAtEn = c.confirmedAt ? ` at ${c.confirmedAt}` : '';
      return {
        id: c.id,
        alleyId: c.alleyId,
        nameKr: c.storeName,
        nameEn: `${c.storeName} (Extended Tonight)`,
        categoryKr: c.category,
        categoryEn: c.category,
        openUntil: c.openUntil,
        nightPass: c.nightPass,
        tags: Array.from(new Set(['연장 확정', ...c.tags])),
        noteKr: `${al?.name ?? '인근 골목'} · ${confirmedAtKr}연장 영업 확정 (평소 마감 ${c.usualClose})`,
        noteEn: `${al?.name ?? 'Nearby Alley'} · Extended hours confirmed${confirmedAtEn}`,
        isLiveMerchant: true,
      };
    });
    return [...liveSpots, ...SAMPLE_SPOTS];
  }, [commitments, up.id]);

  const filteredSpots = useMemo(() => {
    if (filter === '전체') return allSpots;
    if (filter === '연장 확정만') return allSpots.filter((s) => s.isLiveMerchant);
    return allSpots.filter((s) => s.tags.includes(filter));
  }, [allSpots, filter]);

  const issueNightPass = (spot: SampleSpot) => {
    const code = `DDP-${String(Math.floor(1000 + Math.random() * 9000))}`;
    setIssuedPass({
      storeName: lang === 'kr' ? spot.nameKr : spot.nameEn,
      code,
      openUntil: spot.openUntil,
    });
  };

  return (
    <div className="citizen-wrap">
      {/* 시민 유입 채널 명시: 앱 설치 없이 DDP 출구 전광판·바닥 사인 QR 스캔으로 즉시 진입 + 서울페이+ 제휴 PoC */}
      <div className="channel-strip" role="note">
        <span className="ch-badge qr">현장 QR 진입</span>
        <p>
          <strong>{lang === 'kr' ? '시민 무설치 유입 채널:' : 'Zero-Install Entry:'}</strong>{' '}
          {lang === 'kr'
            ? 'DDP 출구 전광판·바닥 유도 사인 QR을 스캔하면 바로 열리는 웹 패스입니다. 2,000원 골목 할인은 서울페이+ · 중구 야간 페스타 예산과 연계하는 PoC 모델입니다.'
            : 'Opens instantly via DDP exit QR signage (no app download). ₩2,000 alley discount is structured as a SeoulPay+ district PoC.'}
        </p>
      </div>

      {/* 상단: 시민용 빠른 귀가·우회 비교 히어로 + 막차 골든타임 카운트다운 + 안심귀가 배지 */}
      <section className="bento-card citizen-hero">
        <div className="bc-head">
          <div>
            <p className="d-card-k">
              {lang === 'kr'
                ? `${up.name} (${up.end} 종료) · 시민·외국인 야간 골목 패스`
                : `${up.name} (Ends ${up.end}) · Night-Alley Detour & Open Spots`}
            </p>
            <h2>
              {lang === 'kr'
                ? '붐비는 역 앞 대기 대신, 5분 골목길로 빠르게 이동하고 할인 받으세요'
                : 'Skip the crowded subway exit — stroll 5 min through lively alleys'}
            </h2>
          </div>
          <div className="mini-seg" role="group" aria-label="언어 전환">
            <button type="button" aria-pressed={lang === 'kr'} onClick={() => setLang('kr')}>
              한국어
            </button>
            <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>
              English
            </button>
          </div>
        </div>

        {/* 야간 특화: 막차 골든타임 카운트다운 & 안심·저소음 귀가 배지 */}
        <div className="night-strip">
          <div className="ns-item">
            <span className="ns-k">{lang === 'kr' ? '신당역 2호선 막차' : 'Line 2 Last Train'}</span>
            <strong className="num">23:46</strong>
            <small>{lang === 'kr' ? '종료(21:00) 기준 166분 여유' : '166 min after event'}</small>
          </div>
          <div className="ns-item">
            <span className="ns-k">{lang === 'kr' ? '심야 올빼미버스' : 'Night Owl Bus'}</span>
            <strong className="num">N16 · N30</strong>
            <small>{lang === 'kr' ? '00:05~03:40 광희동 정류장' : '00:05–03:40 Gwanghui Stop'}</small>
          </div>
          <div className="ns-item">
            <span className="ns-k">{lang === 'kr' ? '야간 안심·상생 경로' : 'Safe & Quiet Route'}</span>
            <strong>{lang === 'kr' ? '스마트보안등 · CCTV 밀집' : 'Well-lit CCTV Street'}</strong>
            <small>{lang === 'kr' ? '상업 골목 우선 유도 · 주거지 22:30 저소음' : 'Commercial street priority · Quiet residential zone'}</small>
          </div>
        </div>

        {/* 서울시 실시간 API 연결 시 실제 동대문 관광특구 혼잡도·기온 배너 표시 */}
        {seoulLive?.connected && seoulLive.citydata && (
          <div className="seoul-live-strip">
            <span className="sl-dot" aria-hidden="true" />
            <strong>실시간 서울시 도시데이터 ({seoulLive.citydata.areaName})</strong>
            <span>
              현재 혼잡도 <b>{seoulLive.citydata.congestLevel}</b>
              {seoulLive.citydata.temp ? ` · 기온 ${seoulLive.citydata.temp}°C` : ''}
              {seoulLive.bikes.length > 0 ? ` · 인근 따릉이 ${seoulLive.bikes.reduce((a, b) => a + b.bikesAvailable, 0)}대 이용 가능` : ''}
            </span>
          </div>
        )}

        <div className="detour-compare">
          <div className="dc-box warn">
            <span className="dc-tag warn">{lang === 'kr' ? '혼잡 주의 · 직행' : 'Crowded · Direct'}</span>
            <strong>{lang === 'kr' ? detour?.station.name ?? '동대문역사문화공원역' : 'DDP History & Culture Park Stn'}</strong>
            <p>
              {lang === 'kr'
                ? `${detour?.from ?? '21:10'}~${detour?.to ?? '21:20'} 출구 최대 ${nf.format(detour?.peak ?? 2840)}명/10분 집중 · 개찰구 대기 예상`
                : `Peak ${nf.format(detour?.peak ?? 2840)} exits/10 min (${detour?.from ?? '21:10'}–${detour?.to ?? '21:20'}) · Gate queue expected`}
            </p>
          </div>

          <div className="dc-box rec">
            <span className="dc-tag rec">{lang === 'kr' ? '추천 우회 · 쾌적' : 'Recommended · Smooth'}</span>
            <strong>
              {lang === 'kr'
                ? `${detour?.alley.name ?? '광희동 골목'} 경유 → ${detour?.altStation.name ?? '신당역'} (2·6호선)`
                : `Via Gwanghui Alley → Sindang Stn (Line 2/6)`}
            </strong>
            <p>
              {lang === 'kr'
                ? '도보 7분 (따릉이 3분) · 혼잡 기준 미만 · 골목 밤패스 2,000원 즉시 할인 · 막차 23:40까지 여유'
                : '7 min walk (3 min bike) · Below crowd threshold · ₩2,000 Night Pass discount · Last train 23:40'}
            </p>
          </div>
        </div>
      </section>

      <PledgeSection eventId={up.id} lang={lang} />

      {/* 하단 2단: 좌측 지금 열린 골목 가게 + 우측 실시간 우회 지도 & 밤패스 인증 */}
      <div className="citizen-grid">
        <section className="bento-card">
          <div className="bc-head">
            <div>
              <h2>
                {lang === 'kr' ? '지금 열려 있는 우회 골목 가게' : 'Open Late Along Your Detour'} <KindTag kind="sample" />
              </h2>
              <p className="caption">
                {lang === 'kr'
                  ? '상인 탭에서 사장님이 연장 영업을 확정하면 실시간으로 최상단에 올라옵니다.'
                  : 'Stores confirmed open late by owners appear live at the top.'}
              </p>
            </div>
            <button type="button" className="btn btn-quiet btn-sm" onClick={onOpenCoach}>
              {lang === 'kr' ? '사장님 연장 등록 ›' : 'Owner Check-in ›'}
            </button>
          </div>

          <div className="spot-filters" role="group" aria-label="야간 상생 필터">
            {FILTERS.map((f) => (
              <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>
                {f}
                {f === '연장 확정만' && commitments.length > 0 ? ` (${commitments.length})` : ''}
              </button>
            ))}
          </div>

          {filteredSpots.length === 0 ? (
            <div className="spot-empty">
              <p>
                {filter === '연장 확정만'
                  ? '아직 사장님이 확정한 매장이 없습니다. [상인 예보·코치] 탭에서 오늘 밤 연장 영업을 확정하면 여기에 바로 표시됩니다.'
                  : '선택한 조건에 맞는 매장이 없습니다.'}
              </p>
              {filter === '연장 확정만' && (
                <button type="button" className="btn btn-primary btn-sm" onClick={onOpenCoach}>
                  상인 예보·코치에서 연장 확정해 보기
                </button>
              )}
            </div>
          ) : (
            <ul className="spot-list">
              {filteredSpots.map((sp) => {
                const al = alleyById(sp.alleyId);
                const lift = al ? values[al.cellId] ?? 0 : 0;
                const active = sp.alleyId === alleyId;
                return (
                  <li key={sp.id} className={`spot-item ${sp.isLiveMerchant ? 'is-live' : ''} ${active ? 'is-active' : ''}`}>
                    <div className="spot-top">
                      <div>
                        <div className="spot-title-row">
                          <strong>{lang === 'kr' ? sp.nameKr : sp.nameEn}</strong>
                          {sp.isLiveMerchant ? (
                            <span className="spot-badge live">{lang === 'kr' ? '방금 연장 확정' : 'Live Open'}</span>
                          ) : (
                            <span className="spot-badge">{lang === 'kr' ? sp.categoryKr : sp.categoryEn}</span>
                          )}
                        </div>
                        <p className="spot-note">{lang === 'kr' ? sp.noteKr : sp.noteEn}</p>
                      </div>
                      <div className="spot-time">
                        <strong className="num">{sp.openUntil}</strong>
                        <span>{lang === 'kr' ? '까지 영업' : 'Open until'}</span>
                      </div>
                    </div>

                    <div className="spot-foot">
                      <div className="spot-tags">
                        {al && (
                          <span>
                            {al.name} · {walkMin(al.distanceM)}분 ({signedPct(lift)})
                          </span>
                        )}
                        {sp.tags.slice(0, 3).map((t) => (
                          <span key={t} className="st-chip">
                            {t}
                          </span>
                        ))}
                      </div>
                      <div className="spot-actions">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onSelectAlley(sp.alleyId)}>
                          {lang === 'kr' ? '지도 위치' : 'Map'}
                        </button>
                        {sp.nightPass && (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => issueNightPass(sp)}>
                            {lang === 'kr' ? '2,000원 밤패스' : '₩2,000 Pass'}
                          </button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="citizen-side">
          {/* 발급된 시민 밤패스 인증 카드 */}
          {issuedPass && (
            <section className="bento-card pass-ticket" aria-live="polite">
              <div className="bc-head">
                <div>
                  <p className="d-card-k">{lang === 'kr' ? '골목 방문 인증 할인 패스 (모의 발급)' : 'Alley Night Pass (Demo)'}</p>
                  <h3>{issuedPass.storeName}</h3>
                </div>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setIssuedPass(null)}>
                  닫기
                </button>
              </div>
              <div className="pass-code-box">
                <div className="pass-qr-row">
                  <svg className="pass-qr" viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
                    <rect width="64" height="64" rx="6" fill="#fffdf7" />
                    <rect x="6" y="6" width="16" height="16" rx="2" fill="#173a2b" />
                    <rect x="9" y="9" width="10" height="10" rx="1" fill="#fffdf7" />
                    <rect x="12" y="12" width="4" height="4" fill="#173a2b" />
                    <rect x="42" y="6" width="16" height="16" rx="2" fill="#173a2b" />
                    <rect x="45" y="9" width="10" height="10" rx="1" fill="#fffdf7" />
                    <rect x="48" y="12" width="4" height="4" fill="#173a2b" />
                    <rect x="6" y="42" width="16" height="16" rx="2" fill="#173a2b" />
                    <rect x="9" y="45" width="10" height="10" rx="1" fill="#fffdf7" />
                    <rect x="12" y="48" width="4" height="4" fill="#173a2b" />
                    <rect x="26" y="8" width="4" height="4" fill="#173a2b" />
                    <rect x="32" y="12" width="6" height="4" fill="#173a2b" />
                    <rect x="26" y="20" width="8" height="4" fill="#173a2b" />
                    <rect x="10" y="28" width="10" height="4" fill="#173a2b" />
                    <rect x="24" y="28" width="12" height="6" fill="#173a2b" />
                    <rect x="42" y="28" width="14" height="4" fill="#173a2b" />
                    <rect x="28" y="40" width="6" height="6" fill="#173a2b" />
                    <rect x="38" y="38" width="8" height="4" fill="#173a2b" />
                    <rect x="50" y="38" width="6" height="10" fill="#173a2b" />
                    <rect x="28" y="50" width="12" height="6" fill="#173a2b" />
                    <rect x="44" y="52" width="12" height="4" fill="#173a2b" />
                  </svg>
                  <div className="pass-qr-info">
                    <span className="pass-amount">SEOULPAY+ PoC · ₩2,000 OFF</span>
                    <strong className="mono">{issuedPass.code}</strong>
                    <small>
                      {lang === 'kr'
                        ? `오늘 ${issuedPass.openUntil}까지 매장 QR 스캔 · 서울페이+ 제휴 정산 시나리오`
                        : `Scan at checkout before ${issuedPass.openUntil} · SeoulPay+ PoC`}
                    </small>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* 시민용 우회 경로 지도 */}
          <section className="map-card compact-map" aria-label="시민 골목 우회 지도">
            <GridMap
              cells={siteFile.cells}
              cellSizeM={site.cellSizeM}
              values={values}
              venue={site.venue}
              stations={site.stations}
              alleys={site.alleys}
              basemap={basemap}
              vworldKey={vworldKey}
              detour={detour ? { alley: detour.alley, congestedStation: detour.station, altStation: detour.altStation } : null}
              highlightStations={detour ? [detour.station.id] : []}
              selectedAlley={alleyId}
              displayMode={displayMode}
              showRings
              showSubway={false}
              showDetour
              onSelectAlley={onSelectAlley}
              padding={{ top: 28, right: 28, bottom: 28, left: 28 }}
            />
          </section>
        </div>
      </div>
    </div>
  );
}
