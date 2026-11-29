// AI 에이전트 5단계 실시간 실행 패널: 수집 -> 예측 엔진 -> 상인 코치 -> 분산 안내 -> 측정·리포트
import { Link } from 'react-router';
import type { AgentId, GuardResult } from '../../lib/agentApi';

export interface AgentStepState {
  id: AgentId;
  name: string;
  role: string;
  status: 'idle' | 'running' | 'done';
  tool?: string;
  args?: Record<string, unknown>;
  elapsedMs?: number;
  summary?: string;
  guard?: GuardResult;
}

export const INITIAL_STEPS: AgentStepState[] = [
  { id: 'collector', name: '1. 수집 에이전트', role: '실시간 도시데이터·행사 일정 감시', status: 'idle' },
  { id: 'forecaster', name: '2. 예측 엔진', role: '250m 격자 30분 단위 골목 유입 계산', status: 'idle' },
  { id: 'coach', name: '3. 상인 코치 에이전트', role: '마감 시각 맞춤 행동 제안·숫자 검사', status: 'idle' },
  { id: 'detour', name: '4. 분산 안내 에이전트', role: '역 혼잡 초과 감시·골목 우회 경로', status: 'idle' },
  { id: 'reporter', name: '5. 측정·리포트 에이전트', role: '행사 확산 실측·구청 보고서·보정', status: 'idle' },
];

interface Props {
  steps: AgentStepState[];
  running: boolean;
  backendConnected: boolean;
  mode: 'live' | 'rules';
  alleyName: string;
  usualClose: string;
  reportEventId: string;
  onRun: () => void;
  onOpenCoach: () => void;
  onShowDetour: () => void;
}

export function AgentPanel({
  steps,
  running,
  backendConnected,
  mode,
  alleyName,
  usualClose,
  reportEventId,
  onRun,
  onOpenCoach,
  onShowDetour,
}: Props) {
  const doneCount = steps.filter((s) => s.status === 'done').length;
  const coachGuard = steps.find((s) => s.id === 'coach')?.guard;

  return (
    <div className="agent-panel">
      <div className="ap-head">
        <div>
          <p className="ap-eyebrow">
            멀티 에이전트 파이프라인
            <span className={`ap-badge ${backendConnected ? 'live' : 'local'}`}>
              {backendConnected ? (mode === 'live' ? 'FastAPI · LLM' : 'FastAPI · 규칙') : '로컬 엔진 · 규칙'}
            </span>
          </p>
          <p className="ap-sub">
            대상: <strong>{alleyName}</strong> · 마감 <strong>{usualClose}</strong> 기준 ({doneCount}/5 완료)
          </p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={onRun} disabled={running}>
          {running ? '실행 중…' : '다시 실행'}
        </button>
      </div>

      {coachGuard && (
        <div className={`ap-guard ${coachGuard.ok ? 'ok' : 'bad'}`}>
          <strong>{coachGuard.ok ? `숫자 환각 검사 통과 (${coachGuard.passed}/${coachGuard.total})` : '숫자 검사 경고'}</strong>
          <span>모든 숫자는 예측 엔진 도구 출력에서만 인용합니다.</span>
        </div>
      )}

      <ol className="ap-list" aria-live="polite">
        {steps.map((s) => (
          <li key={s.id} className={`ap-step is-${s.status}`}>
            <div className="ap-step-top">
              <span className={`ap-dot is-${s.status}`} aria-hidden="true" />
              <div className="ap-step-title">
                <strong>{s.name}</strong>
                <span>{s.role}</span>
              </div>
              <span className="ap-state">
                {s.status === 'done' ? (s.elapsedMs !== undefined ? `${s.elapsedMs}ms` : '완료') : s.status === 'running' ? '실행 중' : '대기'}
              </span>
            </div>

            {s.tool && (
              <div className="ap-tool mono">
                <span>tool: {s.tool}</span>
                {s.args && Object.keys(s.args).length > 0 && (
                  <span className="ap-args">
                    ({Object.entries(s.args)
                      .map(([k, v]) => `${k}=${String(v)}`)
                      .join(', ')})
                  </span>
                )}
              </div>
            )}

            {s.summary && <p className="ap-summary">{s.summary}</p>}
          </li>
        ))}
      </ol>

      <div className="ap-actions">
        <button type="button" className="btn btn-quiet btn-sm" onClick={onOpenCoach}>
          상인 코치에게 묻기
        </button>
        <button type="button" className="btn btn-quiet btn-sm" onClick={onShowDetour}>
          지도에 우회 동선 보기
        </button>
        <Link to={`/r/${reportEventId}`} className="btn btn-ghost btn-sm">
          구청 리포트 열기 ›
        </Link>
      </div>
    </div>
  );
}
