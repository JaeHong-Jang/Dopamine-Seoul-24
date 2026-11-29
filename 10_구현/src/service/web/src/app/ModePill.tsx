// 지금 답을 만드는 경로를 실시간으로 표시한다: FastAPI LLM / FastAPI 규칙 / 로컬 규칙
import { useEffect, useState } from 'react';
import { checkBackendHealth } from '../lib/agentApi';

export type AgentMode = 'live' | 'replay' | 'rules';

// 기본 모드 (정적 컴포넌트 호환용)
export const currentMode: AgentMode = 'rules';

export function ModePill() {
  const [status, setStatus] = useState<{ connected: boolean; mode: 'live' | 'rules' }>({
    connected: false,
    mode: 'rules',
  });

  useEffect(() => {
    let alive = true;
    checkBackendHealth().then((s) => {
      if (alive) setStatus(s);
    });
    return () => {
      alive = false;
    };
  }, []);

  const cls = status.connected ? (status.mode === 'live' ? 'mode-live' : 'mode-replay') : 'mode-rules';
  const text = status.connected
    ? status.mode === 'live'
      ? 'FastAPI · LLM'
      : 'FastAPI · 규칙'
    : '로컬 · 규칙';
  const title = status.connected
    ? 'FastAPI 멀티 에이전트 백엔드에 실시간 연결되어 있습니다.'
    : '백엔드 없이 프론트 예측 엔진과 규칙 모드로 동작 중입니다.';

  return (
    <span className={`mode-pill ${cls}`} title={title}>
      <span className="dot" aria-hidden="true" />
      {text}
    </span>
  );
}
