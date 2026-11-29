// 대시보드 상인 예보·코치 탭: 마감 시각 맞춤 예보 + Ollama AI 코치 + 연장 영업 손익·손익분기 계산기 & 시민 지도 연동 확정
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { alleyById, eventsFile, forecastFile } from '../../data';
import { outlookFor, vsBaselinePct } from '../../lib/actions';
import { askCoachBackend, saveCommitment, type GuardResult } from '../../lib/agentApi';
import { nf, signedPct } from '../../lib/format';
import { TimeBand } from '../../components/charts/TimeBand';
import { KindTag, NumChip } from '../../components/evidence/Evidence';
import { answer, exampleQuestions } from '../merchant/coach/rules';
import { checkAnswer } from '../merchant/coach/guard';
import { resolveKey } from '../merchant/coach/keys';

const CLOSE_OPTIONS = ['21:00', '21:30', '22:00', '22:30'];

interface BusinessPreset {
  id: string;
  label: string;
  avgSpend: number;
  costPct: number;
  hourlyOpCost: number;
  defaultTags: string[];
}

const PRESETS: BusinessPreset[] = [
  { id: 'cafe', label: '카페·디저트', avgSpend: 9000, costPct: 30, hourlyOpCost: 12000, defaultTags: ['연장 확정', '조용한 카페', '혼밥·1인'] },
  { id: 'bunsik', label: '분식·국밥', avgSpend: 13000, costPct: 35, hourlyOpCost: 15000, defaultTags: ['연장 확정', '혼밥·1인', '외국어 메뉴(EN)'] },
  { id: 'pub', label: '호프·야식', avgSpend: 22000, costPct: 38, hourlyOpCost: 18000, defaultTags: ['연장 확정', '심야 23시+', '외국어 메뉴(EN)'] },
];

interface ChatPart {
  t: 'text' | 'ref';
  v?: string;
  key?: string;
  shown?: string;
  label?: string;
}

interface ChatTurn {
  q: string;
  parts: ChatPart[];
  guard: GuardResult;
  via: string;
}

const shownLocal = (key: string) => resolveKey(key)?.shown ?? '??';

function makeLocalTurn(q: string, alleyId: string): ChatTurn {
  const a = answer(q, alleyId, shownLocal);
  const g = checkAnswer(a, alleyId);
  return {
    q,
    parts: a.parts.map((p) =>
      p.t === 'ref'
        ? { t: 'ref', key: p.key, shown: p.shown, label: resolveKey(p.key)?.label ?? p.key }
        : { t: 'text', v: p.v },
    ),
    guard: { passed: g.passed, total: g.total, ok: g.problems.length === 0, problems: g.problems },
    via: '로컬 · 규칙',
  };
}

interface Props {
  alleyId: string;
  usualClose: string;
  backendConnected: boolean;
  onChangeClose: (close: string) => void;
  onOpenCitizen?: () => void;
}

export function MerchantDrawer({ alleyId, usualClose, backendConnected, onChangeClose, onOpenCitizen }: Props) {
  const alley = alleyById(alleyId);
  const o = outlookFor(forecastFile, alleyId, usualClose);
  const pct = o ? vsBaselinePct(o) : null;
  const [turns, setTurns] = useState<ChatTurn[]>(() => [makeLocalTurn(exampleQuestions[0], alleyId)]);
  const [text, setText] = useState('');
  const [asking, setAsking] = useState(false);

  // 오늘 밤 연장 영업 손익 계산기 상태
  const [presetId, setPresetId] = useState<string>('pub');
  const [avgSpend, setAvgSpend] = useState<number>(22000);
  const [costPct, setCostPct] = useState<number>(38);
  const [hourlyOpCost, setHourlyOpCost] = useState<number>(18000);
  const [storeName, setStoreName] = useState<string>(() => `${alley?.name ?? '광희동'} 우리 가게`);
  const [nightPass, setNightPass] = useState<boolean>(true);
  const [confirmedMsg, setConfirmedMsg] = useState<string | null>(null);
  const [savingCommit, setSavingCommit] = useState(false);

  const applyPreset = (p: BusinessPreset) => {
    setPresetId(p.id);
    setAvgSpend(p.avgSpend);
    setCostPct(p.costPct);
    setHourlyOpCost(p.hourlyOpCost);
  };

  // 엔진 p10 / p50 / p90 예상 추가 손님 수 기반 손익 계산 (가정값 명시)
  const extendHours = o && o.extendMin > 0 ? o.extendMin / 60 : 0;
  const opCostTotal = Math.round(hourlyOpCost * extendHours);
  const marginPerCustomer = Math.max(1, Math.round(avgSpend * (1 - costPct / 100)));
  const salesP50 = (o?.extraCustomers ?? 0) * avgSpend;
  const salesP10 = (o?.extraCustomersP10 ?? 0) * avgSpend;
  const salesP90 = (o?.extraCustomersP90 ?? 0) * avgSpend;
  const netProfitP50 = (o?.extraCustomers ?? 0) * marginPerCustomer - opCostTotal;
  const netProfitP10 = (o?.extraCustomersP10 ?? 0) * marginPerCustomer - opCostTotal;
  const netProfitP90 = (o?.extraCustomersP90 ?? 0) * marginPerCustomer - opCostTotal;
  const breakEvenCustomers = extendHours > 0 ? Math.ceil(opCostTotal / marginPerCustomer) : 0;
  const recommendExtend = Boolean(o?.extendUntil && netProfitP50 > 0);

  const handleConfirmOpen = async () => {
    if (!o?.extendUntil || savingCommit) return;
    setSavingCommit(true);
    const preset = PRESETS.find((x) => x.id === presetId) ?? PRESETS[2];
    const cleanName = storeName.trim() || `${alley?.name ?? '골목'} 우리 가게`;
    await saveCommitment({
      id: `merchant-${alleyId}`,
      alleyId,
      storeName: cleanName,
      category: preset.label,
      openUntil: o.extendUntil,
      usualClose,
      nightPass,
      tags: preset.defaultTags,
    });
    setConfirmedMsg(`'${cleanName}' 오늘 ${o.extendUntil}까지 연장 영업이 시민 야간 가이드에 공개되었습니다.`);
    setSavingCommit(false);
  };

  const ask = async (q: string) => {
    const clean = q.trim();
    if (!clean || asking) return;
    setAsking(true);
    setText('');
    const remote = await askCoachBackend(clean, alleyId, usualClose, backendConnected);
    if (remote) {
      const via =
        remote.provider === 'ollama' && remote.model
          ? `Ollama · ${remote.model}${remote.elapsedMs ? ` (${(remote.elapsedMs / 1000).toFixed(1)}s)` : ''}`
          : remote.mode === 'live'
            ? `FastAPI · ${remote.model ?? 'LLM'}`
            : 'FastAPI · 규칙';
      setTurns((prev) => [
        ...prev,
        {
          q: clean,
          parts: remote.parts,
          guard: remote.guard,
          via,
        },
      ]);
    } else {
      setTurns((prev) => [...prev, makeLocalTurn(clean, alleyId)]);
    }
    setAsking(false);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void ask(text);
  };

  const fmtWon = (v: number) => `${v >= 0 ? '+' : '-'}${nf.format(Math.abs(v))}원`;

  return (
    <div className="drawer-stack">
      <div className="d-card">
        <div className="d-card-head">
          <div>
            <p className="d-card-k">
              {eventsFile.upcoming.name} · {eventsFile.upcoming.end} 종료
            </p>
            <h3 className="d-card-title">{alley?.name}</h3>
          </div>
          <Link to={`/m?alley=${alleyId}`} className="small">
            모바일 앱 열기 ›
          </Link>
        </div>

        <div className="close-row">
          <span className="d-card-k">평소 마감</span>
          <div className="mini-seg" role="group" aria-label="평소 마감 시각">
            {CLOSE_OPTIONS.map((t) => (
              <button key={t} type="button" aria-pressed={usualClose === t} onClick={() => onChangeClose(t)}>
                {t}
              </button>
            ))}
          </div>
        </div>

        {o && (
          <>
            <p className="md-lead">
              {o.extendUntil ? (
                <>
                  <strong>{o.extendUntil}</strong>까지 <strong>{o.extendMin}분</strong> 더 열면 손님 약{' '}
                  <strong>{nf.format(o.extraCustomers)}명</strong> 추가 예상
                  {pct !== null && <span className="md-lift"> ({signedPct(pct)})</span>}
                </>
              ) : (
                <>평소({usualClose})대로 마감하셔도 돼요.</>
              )}
            </p>
            <TimeBand
              series={o.series}
              compact
              height={138}
              highlight={o.extendUntil ? { from: usualClose, to: o.extendUntil } : null}
            />
          </>
        )}
      </div>

      <div className="d-card">
        <div className="d-card-head">
          <h3 className="d-card-title">상인 코치에게 묻기</h3>
          <span className="d-card-k">숫자 누르면 근거 표시</span>
        </div>

        <div className="dc-log" aria-live="polite">
          {turns.map((t, i) => (
            <div key={i} className="dc-turn">
              <p className="dc-q">{t.q}</p>
              <div className="dc-a">
                <p>
                  {t.parts.map((p, j) =>
                    p.t === 'ref' ? (
                      <NumChip key={j} shown={p.shown ?? '—'} label={p.label ?? p.key ?? ''} />
                    ) : (
                      <span key={j}>{p.v}</span>
                    ),
                  )}
                </p>
                <div className="dc-meta">
                  <span>{t.via}</span>
                  {t.guard.total > 0 && (
                    <span className={`dc-guard ${t.guard.ok ? 'ok' : 'bad'}`}>
                      숫자 검사 {t.guard.ok ? `통과 ${t.guard.passed}/${t.guard.total}` : '실패'}
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="dc-chips">
          {exampleQuestions.map((q) => (
            <button key={q} type="button" onClick={() => void ask(q)} disabled={asking}>
              {q}
            </button>
          ))}
        </div>

        <form className="dc-form" onSubmit={onSubmit}>
          <label className="visually-hidden" htmlFor="dash-coach-input">
            코치에게 질문
          </label>
          <input
            id="dash-coach-input"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={backendConnected ? '예: 몇 시까지 열까요? 오늘 재고는 얼마나 준비할까요?' : '예: 몇 시까지 열까요?'}
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={!text.trim() || asking}>
            {asking ? '생각 중…' : '묻기'}
          </button>
        </form>
      </div>

      {/* 상인 체감 핵심 가치: 오늘 밤 연장 영업 손익·손익분기 계산기 + 시민 야간 가이드 실시간 공개 연동 */}
      <section className="d-card span-2 profit-card" aria-label="오늘 밤 연장 영업 손익 계산기">
        <div className="d-card-head">
          <div>
            <p className="d-card-k">상인 의사결정 시뮬레이터 · 내 가게 원가·인건비 기준</p>
            <h3 className="d-card-title">
              오늘 밤 연장 영업하면 실제로 남을까? <KindTag kind="assumption" />
            </h3>
          </div>
          <div className="mini-seg" role="group" aria-label="업종 프리셋">
            {PRESETS.map((p) => (
              <button key={p.id} type="button" aria-pressed={presetId === p.id} onClick={() => applyPreset(p)}>
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="profit-grid">
          {/* 좌측: 내 가게 객단가·운영비 조정 + 연장 공개 설정 */}
          <div className="profit-controls">
            <label className="pf-slider">
              <div className="pf-row">
                <span>1인 평균 객단가</span>
                <strong className="num">{nf.format(avgSpend)}원</strong>
              </div>
              <input
                type="range"
                min={5000}
                max={35000}
                step={1000}
                value={avgSpend}
                onChange={(e) => setAvgSpend(Number(e.target.value))}
              />
            </label>

            <label className="pf-slider">
              <div className="pf-row">
                <span>재료 원가율</span>
                <strong className="num">{costPct}%</strong>
              </div>
              <input
                type="range"
                min={15}
                max={65}
                step={1}
                value={costPct}
                onChange={(e) => setCostPct(Number(e.target.value))}
              />
            </label>

            <label className="pf-slider">
              <div className="pf-row">
                <span>시간당 연장 운영비 (알바·전기)</span>
                <strong className="num">{nf.format(hourlyOpCost)}원/시간</strong>
              </div>
              <input
                type="range"
                min={0}
                max={35000}
                step={1000}
                value={hourlyOpCost}
                onChange={(e) => setHourlyOpCost(Number(e.target.value))}
              />
            </label>

            <div className="pf-store-box">
              <label htmlFor="pf-store-name" className="d-card-k">
                시민 지도에 표시할 가게 이름
              </label>
              <div className="pf-store-row">
                <input
                  id="pf-store-name"
                  type="text"
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  placeholder="예: 광희동 심야 국수"
                />
                <label className="pf-check">
                  <input type="checkbox" checked={nightPass} onChange={(e) => setNightPass(e.target.checked)} />
                  <span>밤패스 2,000원 할인 참여</span>
                </label>
              </div>
            </div>
          </div>

          {/* 우측: 손익 판정 + 3대 지표 + 원클릭 시민 공개 확정 */}
          <div className="profit-result">
            {o?.extendUntil ? (
              <>
                <div className={`pf-verdict ${recommendExtend ? 'go' : 'hold'}`}>
                  <strong>
                    {recommendExtend
                      ? `${o.extendUntil}까지 ${o.extendMin}분 연장 추천 (${fmtWon(netProfitP50)} 순이익 예상)`
                      : `평소(${usualClose}) 마감 권장 (운영비 대비 ${fmtWon(netProfitP50)} 예상)`}
                  </strong>
                  <span>
                    {recommendExtend
                      ? `예상 추가 손님 ${nf.format(o.extraCustomers)}명(범위 ${o.extraCustomersP10}~${o.extraCustomersP90}명) 기준으로 본전(${breakEvenCustomers}명)을 넘겨 수익이 남습니다.`
                      : `연장 운영비 ${nf.format(opCostTotal)}원을 넘기려면 손님이 최소 ${breakEvenCustomers}명 필요하지만, 예상 손님은 ${o.extraCustomers}명입니다.`}
                  </span>
                </div>

                <div className="pf-kpis">
                  <div className="pf-kpi">
                    <span>예상 추가 매출 (p50)</span>
                    <strong className="num">{nf.format(salesP50)}원</strong>
                    <small className="num">
                      범위 {nf.format(salesP10)}~{nf.format(salesP90)}원
                    </small>
                  </div>
                  <div className="pf-kpi">
                    <span>예상 추가 순이익</span>
                    <strong className={`num ${netProfitP50 > 0 ? 'pos' : 'neg'}`}>{fmtWon(netProfitP50)}</strong>
                    <small className="num">
                      범위 {fmtWon(netProfitP10)}~{fmtWon(netProfitP90)}
                    </small>
                  </div>
                  <div className="pf-kpi">
                    <span>손익분기 손님 수</span>
                    <strong className="num">딱 {breakEvenCustomers}명</strong>
                    <small className="num">연장 비용 {nf.format(opCostTotal)}원 기준</small>
                  </div>
                </div>

                <div className="pf-cta-row">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={savingCommit}
                    onClick={() => void handleConfirmOpen()}
                  >
                    {savingCommit ? '등록 중…' : `오늘 ${o.extendUntil}까지 연장 확정 → 시민 지도에 공개`}
                  </button>
                  {onOpenCitizen && (
                    <button type="button" className="btn btn-quiet btn-sm" onClick={onOpenCitizen}>
                      시민 야간 가이드 보기 ›
                    </button>
                  )}
                </div>
                {confirmedMsg && <p className="pf-confirmed">{confirmedMsg}</p>}
              </>
            ) : (
              <div className="pf-verdict hold">
                <strong>오늘 {usualClose} 이후에는 평소 대비 뚜렷한 유입 증가가 없습니다.</strong>
                <span>인건비와 재료 손실을 줄이기 위해 평소 시각({usualClose})에 마감하는 편이 유리합니다.</span>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
