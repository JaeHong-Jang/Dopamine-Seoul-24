// 오늘 밤 (F4): 유입 요약 배지 + 큰 문장 하나 + 시간대 막대 + 내 마감 시각 맞춤 권장 행동 + 준비 체크리스트
import { useState } from 'react';
import { Link } from 'react-router';
import { eventsFile, forecastFile, isSample } from '../../data';
import { outlookFor, vsBaselinePct } from '../../lib/actions';
import { nf, signedPct } from '../../lib/format';
import { TimeBand } from '../../components/charts/TimeBand';
import { KindTag, NumChip, WrittenBy } from '../../components/evidence/Evidence';
import { currentMode } from '../../app/ModePill';
import { resolveKey } from './coach/keys';
import { ThresholdCard } from './ThresholdCard';

// 키로 엔진 값을 불러와 칩으로 보여 준다 (코치와 같은 경로)
function Num({ k }: { k: string }) {
  const r = resolveKey(k);
  if (!r) return <span>—</span>;
  return <NumChip shown={r.shown} label={r.label} />;
}

const CLOSE_OPTIONS = ['21:00', '21:30', '22:00', '22:30'];

export function Tonight({ alleyId, preview = false }: { alleyId: string; preview?: boolean }) {
  const defaultClose = forecastFile.assumptions.usualClose;
  const [usualClose, setUsualClose] = useState(defaultClose);
  const o = outlookFor(forecastFile, alleyId, usualClose);
  const up = eventsFile.upcoming;
  const [accepted, setAccepted] = useState(false);
  const [checks, setChecks] = useState<Record<string, boolean>>({ extend: true, sign: false, menu: false });
  const [more, setMore] = useState(false);
  const k = (f: string) => `o:${alleyId}:${f}`;
  if (!o) return <p className="m-big">이 골목은 아직 오늘 예보가 없어요.</p>;

  const pct = vsBaselinePct(o);
  const isCustomClose = usualClose !== defaultClose;
  const toggleCheck = (key: string) => setChecks((c) => ({ ...c, [key]: !c[key] }));

  return (
    <div className="tonight">
      <div className="m-status-row">
        <span className={`m-status-pill ${pct !== null && pct >= 15 ? 'busy' : 'normal'}`}>
          {pct !== null && pct >= 15 ? `평소보다 유입 많음 ${signedPct(pct)}` : pct !== null ? `평소 대비 ${signedPct(pct)}` : '오늘 예보'}
        </span>
        <KindTag kind={isSample ? 'sample' : 'forecast'} />
      </div>

      <p className="m-event">
        오늘 밤 {up.name} · <Num k="e:upcoming:end" /> 끝나요
      </p>

      {o.riseFrom ? (
        <h2 className="m-big">
          <Num k={k('riseFrom')} />
          부터 지나가는 사람이 늘어요
        </h2>
      ) : (
        <h2 className="m-big">오늘은 평소와 비슷해요</h2>
      )}
      <p className="m-sub">
        가장 많은 때 <Num k={k('peakTime')} /> · <Num k={k('peakP50')} /> 안팎 (<Num k={`f:${alleyId}:${o.peak.time}:p10`} />~
        <Num k={`f:${alleyId}:${o.peak.time}:p90`} />)
      </p>

      <TimeBand
        series={o.series}
        compact
        height={146}
        highlight={o.extendUntil ? { from: usualClose, to: o.extendUntil } : null}
      />

      {!preview && (
        <div className="m-close-pick">
          <span className="m-close-label">우리 가게 평소 마감</span>
          <div className="m-close-btns" role="group" aria-label="평소 마감 시각 선택">
            {CLOSE_OPTIONS.map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={usualClose === t}
                onClick={() => {
                  setUsualClose(t);
                  setAccepted(false);
                }}
              >
                {t}
              </button>
            ))}
          </div>
        </div>
      )}

      {o.extendUntil ? (
        <section className="m-action" aria-label="권장 행동">
          <p className="m-action-title">
            {isCustomClose ? (
              <>
                <NumChip shown={o.extendUntil} label={`예측 엔진 · 마감 ${usualClose} 기준 연장 권장`} />
                까지 <NumChip shown={`${o.extendMin}분`} label={`예측 엔진 · ${usualClose} 이후 연장 시간`} /> 더 열면
                <br />
                손님 약 <NumChip shown={`${nf.format(o.extraCustomers)}명`} label={`예측 엔진 · 통행 ${nf.format(o.extraPassers)}명 × 전환율 가정`} />을 더 만나요
              </>
            ) : (
              <>
                <Num k={k('extendUntil')} />
                까지 <Num k={k('extendMin')} /> 더 열면
                <br />
                손님 약 <Num k={k('extraCustomers')} />을 더 만나요
              </>
            )}
          </p>
          <p className="caption">
            그 시간 지나가는{' '}
            {isCustomClose ? (
              <NumChip shown={`${nf.format(o.extraPassers)}명`} label={`예측 엔진 · ${usualClose}~${o.extendUntil} 통행 p50 합`} />
            ) : (
              <Num k={k('extraPassers')} />
            )}{' '}
            중 <Num k="a:conversion" />가 들어온다고 가정했어요.
          </p>

          {accepted ? (
            <div className="m-checklist" role="status">
              <div className="m-check-head">
                <strong>오늘 밤 준비에 넣었어요</strong>
                <button type="button" className="m-undo" onClick={() => setAccepted(false)}>
                  취소
                </button>
              </div>
              <label className="m-check-item">
                <input type="checkbox" checked={checks.extend} onChange={() => toggleCheck('extend')} />
                <span>{o.extendUntil}까지 영업 연장 안내 붙여 두기</span>
              </label>
              <label className="m-check-item">
                <input type="checkbox" checked={checks.sign} onChange={() => toggleCheck('sign')} />
                <span>{o.riseFrom ?? up.end} 전 역 쪽 길목으로 입간판 옮기기</span>
              </label>
              <label className="m-check-item">
                <input type="checkbox" checked={checks.menu} onChange={() => toggleCheck('menu')} />
                <span>행사 직후 둘이 빠르게 먹는 세트 준비</span>
              </label>
            </div>
          ) : (
            <button type="button" className="btn btn-primary m-cta" onClick={() => setAccepted(true)}>
              이렇게 할게요
            </button>
          )}
        </section>
      ) : (
        <section className="m-action">
          <p className="m-action-title">평소({usualClose})대로 영업하셔도 돼요</p>
          <p className="caption">{usualClose} 이후에는 평소 대비 15% 이상 뚜렷하게 늘지 않는 것으로 예상돼요.</p>
        </section>
      )}

      {!preview && (
        <ThresholdCard alleyId={alleyId} eventId={up.id} usualClose={usualClose} suggestedUntil={o.extendUntil} />
      )}

      {!preview && (
        <>
          <button type="button" className="m-more" aria-expanded={more} onClick={() => setMore((v) => !v)}>
            다른 방법 보기 {more ? '▴' : '▾'}
          </button>
          {more && (
            <ul className="m-more-list">
              <li>
                <Num k={k('riseFrom')} /> 전에 입간판을 역 쪽 길목으로 옮겨 두기
              </li>
              <li>행사 끝나는 시간에 맞춰 둘이 먹기 좋은 세트 메뉴 내기</li>
              <li>
                <Link to={`/m/coach?alley=${alleyId}`}>코치에게 자세히 물어보기 ›</Link>
              </li>
            </ul>
          )}
          <p className="m-foot">
            <WrittenBy mode={currentMode} /> · 예측 계산 {forecastFile.computedAt.slice(11, 16)} · 숫자를 누르면 출처가 나와요
          </p>
        </>
      )}
    </div>
  );
}
