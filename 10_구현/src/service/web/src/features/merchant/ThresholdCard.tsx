// "몇 명이면 여시겠어요?" — 상인이 연장 영업 기준선을 걸고, 약속이 차는 것을 실시간으로 본다
import { useState } from 'react';
import { Link } from 'react-router';
import { isPresent } from '../../app/present';
import { confirmVisit, createThreshold, fetchThresholds, prefillThreshold, type Threshold } from '../../lib/agentApi';
import { usePoll } from '../../lib/usePoll';
import './threshold.css';

const MY_KEY = 'night_alley_my_threshold';
const UNTIL_OPTIONS = ['22:30', '23:00', '23:30', '24:00'];

interface Props {
  alleyId: string;
  eventId: string;
  usualClose: string;
  suggestedUntil: string | null;
}

export function ThresholdCard({ alleyId, eventId, usualClose, suggestedUntil }: Props) {
  const [myId, setMyId] = useState(() => window.localStorage.getItem(MY_KEY));
  const [need, setNeed] = useState(8);
  const [until, setUntil] = useState(suggestedUntil && UNTIL_OPTIONS.includes(suggestedUntil) ? suggestedUntil : '23:00');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [items, error, reload] = usePoll(fetchThresholds, 3000);
  const mine: Threshold | undefined = items?.find((t) => t.id === myId && t.alleyId === alleyId && t.eventId === eventId);

  // 버튼 동작 공통: 실행 → 다시 불러오기, 실패하면 메시지
  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      reload();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // 기준선 걸기 (가게 id는 골목별 고정이라 다시 걸면 새로 시작)
  const start = () =>
    act(async () => {
      const t = await createThreshold({ id: `th-${alleyId}`, eventId, alleyId, need, openUntil: until, usualClose });
      window.localStorage.setItem(MY_KEY, t.id);
      setMyId(t.id);
    });

  const reset = () => {
    window.localStorage.removeItem(MY_KEY);
    setMyId(null);
  };

  if (error && !items) {
    return (
      <section className="th-card" aria-label="연장 기준선">
        <p className="th-k">몇 명이면 여시겠어요?</p>
        <p className="caption">{error}</p>
      </section>
    );
  }

  if (!mine) {
    return (
      <section className="th-card" aria-label="연장 기준선">
        <p className="th-k">예보만 믿기 불안하다면</p>
        <h3 className="th-title">몇 명이 약속하면 여시겠어요?</h3>
        <div className="th-form">
          <div className="th-stepper" role="group" aria-label="기준 인원">
            <button type="button" onClick={() => setNeed((n) => Math.max(1, n - 1))} aria-label="한 명 줄이기">
              −
            </button>
            <strong className="num">{need}명</strong>
            <button type="button" onClick={() => setNeed((n) => Math.min(40, n + 1))} aria-label="한 명 늘리기">
              +
            </button>
          </div>
          <span>이 약속하면</span>
          <select value={until} onChange={(e) => setUntil(e.target.value)} aria-label="연장 종료 시각">
            {UNTIL_OPTIONS.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
          <span>까지 열게요</span>
        </div>
        <p className="caption">행사장 근처 시민에게 "약속 걸기"가 보여요. 90분 안에 못 채우면 평소({usualClose})대로 닫으면 돼요. 손해 없어요.</p>
        <button type="button" className="btn btn-primary m-cta" disabled={busy} onClick={start}>
          기준선 걸기
        </button>
        {msg && <p className="th-err">{msg}</p>}
      </section>
    );
  }

  const pct = Math.min(100, Math.round((100 * mine.pledged) / mine.need));
  const deadline = mine.deadline.slice(11, 16);
  const pledges = [...mine.pledges].reverse();

  return (
    <section className={`th-card is-${mine.status}`} aria-label="연장 기준선" aria-live="polite">
      {mine.status === 'confirmed' ? (
        <>
          <p className="th-k">기준선 도달</p>
          <h3 className="th-title">연장 확정 · {mine.openUntil}까지 열어요</h3>
          <p className="caption">시민 야간 가이드에 공개됐어요. 손님이 도착하면 번호표를 확인하세요.</p>
        </>
      ) : mine.status === 'expired' ? (
        <>
          <p className="th-k">미성사</p>
          <h3 className="th-title">평소({mine.usualClose})대로 닫으셔도 돼요</h3>
          <p className="caption">{mine.need}명 중 {mine.pledged}명만 약속했어요. 연장 비용은 들지 않았어요.</p>
        </>
      ) : (
        <>
          <p className="th-k">모집 중 · {deadline}까지</p>
          <h3 className="th-title">
            <span className="num">
              {mine.pledged}/{mine.need}
            </span>
            명 약속 — {mine.need - mine.pledged}명 더 모이면 {mine.openUntil}까지 연장
          </h3>
        </>
      )}
      <div className="th-bar" role="progressbar" aria-label="약속 인원" aria-valuenow={Math.min(mine.pledged, mine.need)} aria-valuemin={0} aria-valuemax={mine.need}>
        <span style={{ width: `${pct}%` }} />
      </div>

      {pledges.length > 0 && (
        <ul className="th-pledges">
          {pledges.slice(0, 6).map((p) => (
            <li key={p.code}>
              <span className="mono">{p.code}</span>
              <span>
                {p.party}명{p.simulated ? ' · 시연용' : ''}
              </span>
              {p.visited ? (
                <span className="th-ok">방문 확인</span>
              ) : mine.status === 'confirmed' && !p.simulated ? (
                <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => act(() => confirmVisit(p.code))}>
                  번호표 확인
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      <div className="th-tools">
        {mine.status === 'open' && mine.pledged < mine.need - 1 && (
          <button type="button" className="btn btn-quiet btn-sm" disabled={busy} onClick={() => act(() => prefillThreshold(mine.id))}>
            시연: {mine.need - 1}명까지 채우기
          </button>
        )}
        {mine.status === 'open' && isPresent() && (
          <Link to="/?tab=citizen&arm=B" className="btn btn-quiet btn-sm">시연용 시민 화면</Link>
        )}
        {mine.status === 'confirmed' && (
          <Link to={`/r/${eventId}`} className="btn btn-quiet btn-sm">이 행사 방문 리포트</Link>
        )}
        <button type="button" className="btn btn-quiet btn-sm" onClick={reset}>
          새 기준선
        </button>
      </div>
      {msg && <p className="th-err">{msg}</p>}
    </section>
  );
}
