// 시민 "약속 걸기": B군에게만 모집 중 가게를 보여 주고, 약속이 차면 그 가게가 연장된다
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { alleyById } from '../../data';
import { citizenId, fetchThresholds, pledgeTo, recordExposure, type Pledge } from '../../lib/agentApi';
import { usePoll } from '../../lib/usePoll';
import '../merchant/threshold.css';

export function PledgeSection({ eventId, lang }: { eventId: string; lang: 'kr' | 'en' }) {
  const [params] = useSearchParams();
  const requestedArm = params.get('arm');
  const demoArm = requestedArm === 'A' || requestedArm === 'B' ? requestedArm : null;
  const participantId = citizenId(demoArm);
  const [arm, setArm] = useState<'A' | 'B' | null>(null);
  const [party, setParty] = useState(1);
  const [ticket, setTicket] = useState<(Pledge & { thresholdId: string; storeName: string; openUntil: string }) | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [items, , reload] = usePoll(fetchThresholds, 3000);

  // 처음 열 때 노출 1회 기록 + 무작위 배정 (?arm=B 로 시연 고정)
  useEffect(() => {
    let current = true;
    setArm(null);
    setTicket(null);
    recordExposure(participantId, eventId, demoArm).then(
      (assignedArm) => { if (current) setArm(assignedArm); },
      () => { if (current) setArm(null); },
    );
    return () => { current = false; };
  }, [participantId, eventId, demoArm]);

  // A군(일반 안내)은 이 절을 보지 않는다. 서버가 없으면 조용히 숨긴다
  if (arm !== 'B') return null;
  const thresholds = (items ?? []).filter((t) => t.eventId === eventId);
  const open = thresholds.filter((t) => t.status === 'open');
  const ownThreshold = thresholds.find((t) => t.pledges.some((p) => p.citizenId === participantId));
  const ownPledge = ownThreshold?.pledges.find((p) => p.citizenId === participantId);
  const savedTicket = ownThreshold && ownPledge
    ? { ...ownPledge, thresholdId: ownThreshold.id, storeName: ownThreshold.storeName, openUntil: ownThreshold.openUntil }
    : null;
  const activeTicket = ticket ?? savedTicket;
  const ticketStatus = activeTicket && thresholds.find((t) => t.id === activeTicket.thresholdId)?.status;
  const kr = lang === 'kr';

  // 약속 걸기 → 번호표
  const pledge = async (id: string, storeName: string, openUntil: string) => {
    setMsg(null);
    setPendingId(id);
    try {
      const r = await pledgeTo(id, participantId, party);
      setTicket({ ...r.pledge, thresholdId: id, storeName, openUntil });
      reload();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setPendingId(null);
    }
  };

  return (
    <section className="bento-card" aria-label="약속 걸기" aria-live="polite">
      <div className="bc-head">
        <div>
          <p className="d-card-k">{kr ? '사장님이 기다리는 중' : 'Owners are waiting'}</p>
          <h2>{kr ? '약속이 모이면 문을 더 열어요' : 'Pledge a visit — they stay open when enough join'}</h2>
          <p className="caption">
            {kr
              ? '기준 인원이 차면 연장 영업이 확정되고, 못 차면 아무 일도 없어요. 결제는 가게에서 평소대로.'
              : 'If enough people pledge, the store extends its hours. If not, nothing happens. Pay at the store as usual.'}
          </p>
        </div>
      </div>

      {activeTicket && (
        <div className={`th-card is-${ticketStatus ?? 'open'}`}>
          <p className="th-k">{kr ? '내 번호표' : 'My ticket'}</p>
          <h3 className="th-title">
            <span className="mono">{activeTicket.code}</span> · {activeTicket.storeName}
          </h3>
          <p className="caption">
            {ticketStatus === 'confirmed'
              ? kr ? `${activeTicket.party}명 · 연장 확정 · ${activeTicket.openUntil}까지 가게에서 번호표를 보여 주세요`
                : `Party of ${activeTicket.party} · Confirmed · Show your ticket by ${activeTicket.openUntil}`
              : ticketStatus === 'expired'
                ? kr ? '기한 내 기준 인원을 채우지 못했어요.' : 'The store did not reach its minimum by the deadline.'
                : kr ? `${activeTicket.party}명 약속 · 연장 확정을 기다리는 중` : `Party of ${activeTicket.party} · Waiting for confirmation`}
          </p>
        </div>
      )}

      {open.length === 0 ? (
        <p className="caption">{kr ? '지금 모집 중인 가게가 없어요.' : 'No stores are gathering pledges right now.'}</p>
      ) : (
        <>
          <div className="th-form" role="group" aria-label="인원">
            <span>{kr ? '몇 명이 가나요?' : 'Party size'}</span>
            {[1, 2, 3, 4].map((n) => (
              <button key={n} type="button" className="btn btn-ghost btn-sm" aria-pressed={party === n} onClick={() => setParty(n)}>
                {n}
              </button>
            ))}
          </div>
          <ul className="spot-list">
            {open.map((t) => (
              <li key={t.id} className="spot-item">
                <div className="spot-top">
                  <div>
                    <strong>{t.storeName}</strong>
                    <p className="spot-note">
                      {alleyById(t.alleyId)?.name ?? ''} · {kr ? `${t.need - t.pledged}명 더 모이면 ${t.openUntil}까지 연장` : `${t.need - t.pledged} more → open until ${t.openUntil}`}
                    </p>
                  </div>
                  <div className="spot-time">
                    <strong className="num">
                      {t.pledged}/{t.need}
                    </strong>
                    <span>{kr ? '약속' : 'pledged'}</span>
                  </div>
                </div>
                <div className="th-bar">
                  <span style={{ width: `${Math.min(100, (100 * t.pledged) / t.need)}%` }} />
                </div>
                <div className="spot-foot">
                  <span />
                  <button type="button" className="btn btn-primary btn-sm" disabled={pendingId !== null} onClick={() => pledge(t.id, t.storeName, t.openUntil)}>
                    {kr ? `${party}명 약속 걸기` : `Pledge ${party}`}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {msg && <p className="th-err">{msg}</p>}
    </section>
  );
}
