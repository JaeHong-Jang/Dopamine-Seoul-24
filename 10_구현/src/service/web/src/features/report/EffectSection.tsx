// 현재 방문 확인 기록과 실증 계획용 시뮬레이션을 표시한다.
import { fetchExperimentSummary, type ArmSummary } from '../../lib/agentApi';
import { usePoll } from '../../lib/usePoll';
import '../merchant/threshold.css';

function Arms({ summary }: { summary: ArmSummary }) {
  return (
    <div className="th-arms">
      {(['A', 'B'] as const).map((arm) => {
        const { exposed, visits, per100 } = summary[arm];
        return (
          <div className="th-arm" key={arm}>
            <span className="caption">{arm}군 · {arm === 'A' ? '일반 안내' : '약속 걸기'}</span>
            <strong className="num">{summary.simulated ? `${per100}건` : `${visits}건`}</strong>
            <span className="caption">
              {summary.simulated ? '안내 100건당 가상 방문' : '방문 확인'} · {exposed}건 안내
            </span>
          </div>
        );
      })}
    </div>
  );
}

export function EffectSection({ eventId }: { eventId: string }) {
  const [data, error] = usePoll(() => fetchExperimentSummary(eventId), 5000, [eventId]);
  if (!data) {
    return (
      <section>
        <h2 className="sheet-h2">방문 기록과 비교 실험</h2>
        <p className="caption" role="status">{error ? '방문 기록을 불러오지 못했어요. 잠시 후 다시 확인합니다.' : '방문 기록을 불러오는 중…'}</p>
      </section>
    );
  }
  const { live, demo, simulated } = data;
  const assumption = simulated.assumption;
  return (
    <section>
      <h2 className="sheet-h2">방문 기록과 비교 실험</h2>
      <p className="caption">
        시범 운영에서는 참여자를 두 집단에 무작위로 배정하고, 같은 방식으로 방문을 확인합니다.
      </p>
      <h3>시연 방문 기록</h3>
      <p>번호표로 확인한 방문 <strong className="num">{demo?.confirmedVisits ?? 0}건</strong></p>
      {live.A.exposed + live.B.exposed > 0 && (
        <>
          <h3>일반 참여 기록</h3>
          <Arms summary={live} />
          <p className="caption">안내와 방문은 브라우저별로 집계합니다. 현재 방문 확인은 약속 번호표를 받은 참가자에게 적용합니다.</p>
        </>
      )}
      <h3>
        예시 수치 <span className="th-sim">시뮬레이션</span>
      </h3>
      <Arms summary={simulated} />
      {simulated.A.exposed > 0 && simulated.B.exposed > 0 && (
        <p>
          안내 100건당 가상 방문 차이(B군−A군) <strong className="num">{simulated.diffPer100 > 0 ? '+' : ''}{simulated.diffPer100}건</strong>
          {' '}(95% 신뢰구간 {simulated.ci95[0]}~{simulated.ci95[1]}건)
        </p>
      )}
      {assumption && (
        <p className="caption">
          집단별 안내 {assumption.exposedPerArm}건과 방문률 A군 {assumption.pA * 100}% · B군 {assumption.pB * 100}%를 가정했습니다.
        </p>
      )}
    </section>
  );
}
