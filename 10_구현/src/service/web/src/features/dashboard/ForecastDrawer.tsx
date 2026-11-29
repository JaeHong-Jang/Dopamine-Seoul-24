// 대시보드 역 혼잡·우회 탭: 다가오는 행사 예보 + 막차·따릉이·야간상생 공공데이터 연계 + KR/EN 전광판 우회 안내
import { useState } from 'react';
import { alleyById, eventsFile, forecastFile, site } from '../../data';
import { outlookFor, vsBaselinePct, type AlleyOutlook } from '../../lib/actions';
import { computeDetourInfo } from '../../lib/agentApi';
import { md, nf, signedPct, walkMin } from '../../lib/format';
import { LineChart } from '../../components/charts/LineChart';
import { KindTag } from '../../components/evidence/Evidence';

interface Props {
  alleyId: string;
  showDetour: boolean;
  onSelectAlley: (id: string) => void;
  onToggleDetour: () => void;
}

export function ForecastDrawer({ alleyId, showDetour, onSelectAlley, onToggleDetour }: Props) {
  const up = eventsFile.upcoming;
  const outlooks = site.alleys.map((a) => outlookFor(forecastFile, a.id)).filter((x): x is AlleyOutlook => x !== null);
  const detour = computeDetourInfo();
  const [lang, setLang] = useState<'kr' | 'en'>('kr');
  const [copied, setCopied] = useState(false);

  const draftKr = detour
    ? `${detour.from}~${detour.to} ${detour.station.name}이 붐빌 예정이에요. ${detour.alley.name}을 지나 ${detour.altStation.name}으로 가면 혼잡 기준을 넘지 않을 것으로 보여요.`
    : '혼잡 기준 초과 구간이 없어요.';

  const draftEn = detour
    ? `Heavy crowd expected at DDP History & Culture Park Stn (${detour.from}–${detour.to}). Stroll through Gwanghui Alley (5 min) to Sindang Stn (Line 2/6) for a smoother ride.`
    : 'No station congestion alert for tonight.';

  const activeDraft = lang === 'kr' ? draftKr : draftEn;

  const copy = () => {
    if (navigator.clipboard) navigator.clipboard.writeText(activeDraft).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="drawer-stack">
      <div className="d-card">
        <div className="d-card-head">
          <div>
            <p className="d-card-k">다가오는 행사 예보 · {md(up.date)}({up.weekday})</p>
            <h3 className="d-card-title">{up.name} ({up.end} 종료)</h3>
          </div>
          <span className="d-card-k">행 선택 시 지도 연동</span>
        </div>

        <table className="d-tbl">
          <thead>
            <tr>
              <th>골목 (도보)</th>
              <th>최대 30분</th>
              <th>평소 대비</th>
            </tr>
          </thead>
          <tbody>
            {outlooks.map((o) => {
              const a = alleyById(o.alleyId)!;
              const pct = vsBaselinePct(o);
              return (
                <tr key={o.alleyId} aria-selected={o.alleyId === alleyId} onClick={() => onSelectAlley(o.alleyId)}>
                  <td>
                    <strong>{a.name}</strong> <span className="d-card-k">· {walkMin(a.distanceM)}분</span>
                  </td>
                  <td className="num">
                    {o.peak.time} · {nf.format(o.peak.p50)}명
                  </td>
                  <td className="num strong">{pct !== null ? signedPct(pct) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* 대회 추천 공공데이터 확장 연계 (막차 · 따릉이 · 야간상생 소음/휴지통) */}
        <div className="public-combo">
          <div className="pc-head">
            <strong>공공데이터 연계 체류·상생 브리핑</strong>
            <KindTag kind="sample" />
          </div>
          <ul className="pc-list">
            <li>
              <strong>막차 골든타임</strong>
              <span>2·4호선 막차 전 160분 여유 + 심야버스(N16·N30) 연계 안내</span>
            </li>
            <li>
              <strong>따릉이 반경 확장</strong>
              <span>DDP·신당·장충동 대여소 연계로 도보 11분 골목을 3분 생활권으로 연결</span>
            </li>
            <li>
              <strong>야간 상생 필터</strong>
              <span>가로휴지통·도로소음 기준 상업 골목 우선 유도, 주거지 22:30 저소음 안내</span>
            </li>
          </ul>
        </div>
      </div>

      {detour && (
        <div className="d-card">
          <div className="d-card-head">
            <div>
              <p className="d-card-k">역 혼잡 분산 안내 (F8 · 국/영문 전광판)</p>
              <h3 className="d-card-title">{detour.station.name} 출구 예측</h3>
            </div>
            <button type="button" className={`btn btn-sm ${showDetour ? 'btn-primary' : 'btn-quiet'}`} onClick={onToggleDetour}>
              {showDetour ? '지도 우회 켬' : '지도에 표시'}
            </button>
          </div>

          <LineChart
            times={detour.series.map((s) => s.time)}
            lines={[{ id: 'exits', label: '10분 출구 인원 (예측)', values: detour.series.map((s) => s.exits), style: 'forecast' }]}
            threshold={{ value: detour.threshold, label: `기준 ${nf.format(detour.threshold)}명` }}
            markers={[{ at: up.end, label: '종료' }]}
            height={175}
            ariaLabel={`${detour.station.name} 10분 출구 인원 예측`}
          />

          <div className="detour-box">
            <div className="detour-top">
              <span className="d-card-k">전광판 · 외국인 안내 초안</span>
              <div className="mini-seg" role="group" aria-label="안내 언어 선택">
                <button type="button" aria-pressed={lang === 'kr'} onClick={() => setLang('kr')}>
                  한국어
                </button>
                <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>
                  English
                </button>
              </div>
            </div>
            <p className="detour-msg">{activeDraft}</p>
            <div className="detour-foot">
              <span>최대 {nf.format(detour.peak)}명/10분 · {detour.from}~{detour.to}</span>
              <button type="button" className="btn btn-quiet btn-sm" onClick={copy}>
                {copied ? '복사됨' : '전광판 문구 복사'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
