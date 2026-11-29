// 고도화된 10역할 · 3전문조직 · 2게이트 멀티 에이전트 운영 조직도 (CAP2ALL AI 조직도 + 하나은행 실행 기록 스타일)
import { useState } from 'react';
import { Link } from 'react-router';
import type { AgentId } from '../../lib/agentApi';
import type { AgentStepState } from './AgentPanel';

type NodeId = 'orchestrator' | 'collector' | 'forecaster' | 'transit' | 'coach' | 'detour' | 'curator' | 'guard' | 'reporter' | 'approval';

interface NodeMeta {
  id: NodeId;
  code: string;
  color: string;
  division: string;
  name: string;
  shortRole: string;
  mission: string;
  datasets: string[];
  skills: { name: string; fn: string }[];
  outputs: string[];
  reportTo: string;
  linkedStep?: AgentId;
  isGate?: boolean;
}

const NODE_META: Record<NodeId, NodeMeta> = {
  orchestrator: {
    id: 'orchestrator',
    code: 'OR',
    color: '#1f4b38',
    division: '총괄 관제',
    name: '야간경제 오케스트레이터',
    shortRole: '행사 감지 · 3개 전문팀 지휘 · 최종 브리핑',
    mission: '문화행사 종료 2시간 전부터 3개 전문 조직(데이터·예측팀, 현장 개입팀, 검증·성과팀)의 작업을 조율하고 검증 게이트를 통과한 결과만 현장과 구청에 전달합니다.',
    datasets: ['서울시 문화행사 정보 (OA-15486)'],
    skills: [
      { name: '파이프라인 상태 오케스트레이션', fn: 'run_pipeline_events' },
      { name: 'SSE 실시간 이벤트 스트리밍', fn: 'stream_agent_pipeline' },
    ],
    outputs: ['5단계 통합 실행 브리핑', '실시간 대시보드 상태 동기화'],
    reportTo: '최상위 관제 오케스트레이터',
    linkedStep: 'collector',
  },
  collector: {
    id: 'collector',
    code: 'CL',
    color: '#2b5f47',
    division: '데이터·예측팀',
    name: '실시간 수집 에이전트',
    shortRole: '도시데이터 10분 수집 · 행사 일정 감시',
    mission: '서울시 실시간 도시데이터(10분 간격)와 250m 생활인구 격자, 문화행사 일정을 상시 감시해 수집 공백 없이 예측 엔진에 공급합니다.',
    datasets: ['서울시 실시간 도시데이터 (OA-21285)', '서울 생활인구 250m 격자 (OA-23016)'],
    skills: [
      { name: '실시간 수집 상태 점검', fn: 'collect_city_status' },
      { name: '결측 구간 자동 감시', fn: 'detect_collection_gaps' },
    ],
    outputs: ['수집 건수·주기 현황', '행사 종료 시각 트리거'],
    reportTo: '야간경제 오케스트레이터 (OR)',
    linkedStep: 'collector',
  },
  forecaster: {
    id: 'forecaster',
    code: 'FC',
    color: '#c98a2c',
    division: '데이터·예측팀',
    name: '시공간 예측 엔진',
    shortRole: '250m 격자 30분 단위 p10~p90 계산',
    mission: '행사 종료 후 30~90분 동안 골목별 예상 통행량(p10·p50·p90)과 연장 영업 효과를 결정론적 수식으로 계산합니다. 서비스의 모든 숫자는 이 엔진에서만 나옵니다.',
    datasets: ['서울 생활인구 250m 격자 (OA-23016)', '상권분석 추정매출 (OA-15572)'],
    skills: [
      { name: '골목별 30분 유입 예측', fn: 'forecast_alley_flow' },
      { name: '마감 시각 맞춤 연장 계산', fn: 'outlookFor' },
    ],
    outputs: ['30분별 p10~p90 신뢰 구간', '연장 권장 시각·추가 예상 손님'],
    reportTo: '야간경제 오케스트레이터 (OR)',
    linkedStep: 'forecaster',
  },
  transit: {
    id: 'transit',
    code: 'TR',
    color: '#0284c7',
    division: '데이터·예측팀',
    name: '귀가·교통 분석 에이전트',
    shortRole: '막차 골든타임 · 따릉이 잔여 대수 연동',
    mission: '지하철·버스 막차 시각과 실시간 따릉이 대여소 정보를 결합해 "관람객이 귀가 걱정 없이 골목에 머물 수 있는 안전 골든타임"과 500m 밖 이동 수단을 계산합니다.',
    datasets: ['지하철 첫차·막차 정보', '정류소별 막차 시간', '따릉이 대여소 실시간 정보'],
    skills: [
      { name: '골목별 막차 전 체류 가능 시간 산출', fn: 'calc_last_train_window' },
      { name: '인근 따릉이 연계 대여소 탐색', fn: 'find_nearby_ddareungi' },
    ],
    outputs: ['막차 전 골든타임(예: 160분)', 'DDP → 골목 따릉이 이동 안내'],
    reportTo: '시공간 예측 엔진 (FC)',
    linkedStep: 'detour',
  },
  coach: {
    id: 'coach',
    code: 'MC',
    color: '#0f8a5f',
    division: '현장 개입팀',
    name: '상인 코치 에이전트',
    shortRole: '마감 맞춤 연장 제안 · 입간판/세트 처방',
    mission: '예측 엔진 숫자 키만 인용해 상인의 평소 마감 시각에 맞춘 영업 연장, 입간판 이동 시점, 2인 야식 세트 준비를 친절한 해요체로 제안합니다.',
    datasets: ['상권분석 상권영역 (OA-15560)', '예측 엔진 출력'],
    skills: [
      { name: '상인 자연어 Q&A 응답', fn: 'answer_merchant_question' },
      { name: '근거 키 바인딩 생성', fn: 'resolve_citation_keys' },
    ],
    outputs: ['마감 맞춤 연장 영업 제안', '근거 칩 포함 코치 답변'],
    reportTo: '야간경제 오케스트레이터 (OR)',
    linkedStep: 'coach',
  },
  detour: {
    id: 'detour',
    code: 'DT',
    color: '#346353',
    division: '현장 개입팀',
    name: '혼잡 분산 에이전트',
    shortRole: '역 혼잡 초과 탐지 · KR/EN 우회 안내',
    mission: '행사장 인접 역의 10분 출구 인원이 혼잡 기준(1,800명)을 넘는 구간을 감지하고, 덜 붐비는 대안 역으로 이어지는 골목 우회 전광판 문구(국문·영문)를 생성합니다.',
    datasets: ['지하철 역별 승하차 인원 (OA-12252)', '실시간 도시데이터 영문'],
    skills: [
      { name: '역 출구 혼잡 임계 초과 탐지', fn: 'check_station_congestion' },
      { name: '전광판 국·영문 우회 문구 초안', fn: 'draft_bilingual_detour' },
    ],
    outputs: ['혼잡 초과 구간 경고', 'KR/EN 전광판 우회 안내 문구'],
    reportTo: '야간경제 오케스트레이터 (OR)',
    linkedStep: 'detour',
  },
  curator: {
    id: 'curator',
    code: 'NV',
    color: '#4c6b53',
    division: '현장 개입팀',
    name: '야간 상생 큐레이터',
    shortRole: '야경명소 연계 · 소음/휴지통 민원 예방',
    mission: '서울시 야경명소·가로휴지통·도로교통 소음 데이터를 결합해 주거지 소음 민원 우려가 낮고 보행 편의가 좋은 상업 골목으로 야간 산책·야식 동선을 우선 안내합니다.',
    datasets: ['서울시 야경명소 정보', '가로휴지통 설치정보', '도로교통 소음 측정정보'],
    skills: [
      { name: '야경+골목 90분 체류 코스 매칭', fn: 'match_night_course' },
      { name: '주거지 소음·환경 민원 리스크 필터', fn: 'check_coexistence_score' },
    ],
    outputs: ['야간 상생 적합도 점수', '민원 예방형 골목 우선순위'],
    reportTo: '혼잡 분산 에이전트 (DT)',
    linkedStep: 'reporter',
  },
  guard: {
    id: 'guard',
    code: 'GD',
    color: '#b85d19',
    division: '검증·성과팀',
    name: '숫자 환각 검사 게이트',
    shortRole: '엔진 출력 100% 대조 · 미검증 차단',
    mission: '코치 답변과 리포트에 포함된 모든 숫자가 예측 엔진 도구 출력과 일치하는지 자동 검증합니다. 근거 없는 생숫자가 1건이라도 발견되면 발행을 차단합니다.',
    datasets: ['예측 엔진 도구 실행 로그'],
    skills: [
      { name: '인용 키·표기 일치 검증', fn: 'verify_citations' },
      { name: '미인용 생숫자 정규식 차단', fn: 'check_raw_digits' },
    ],
    outputs: ['숫자 검사 통과 배지 (5/5)', '불일치 즉시 차단 로그'],
    reportTo: '야간경제 오케스트레이터 (OR)',
    linkedStep: 'coach',
    isGate: true,
  },
  reporter: {
    id: 'reporter',
    code: 'RP',
    color: '#3b4f44',
    division: '검증·성과팀',
    name: '확산 실측·리포트 에이전트',
    shortRole: '확산 반경·머문 시간 실측 → 엔진 보정',
    mission: '행사 종료 후 실제 250m 격자 생활인구로 확산 반경·머문 시간·골목별 증감을 실측해 자치구 A4 리포트를 발행하고, 오차 데이터를 예측 엔진 재보정으로 되돌립니다.',
    datasets: ['서울 생활인구 250m 격자 (OA-23016)', '백테스트 오차 기록'],
    skills: [
      { name: '거리 띠별 확산 반경 실측', fn: 'measure_event_spill' },
      { name: '자치구 A4 리포트 생성·피드백', fn: 'build_district_report' },
    ],
    outputs: ['A4 인쇄용 구청 성과 리포트', '예측 엔진 오차 보정 신호'],
    reportTo: '야간경제 오케스트레이터 (OR)',
    linkedStep: 'reporter',
  },
  approval: {
    id: 'approval',
    code: 'AP',
    color: '#b85d19',
    division: '검증·성과팀',
    name: '상인·구청 승인 게이트',
    shortRole: '사람 최종 확정 (에이전트는 제안만)',
    mission: '영업 연장·전광판 우회 송출·보상 예산 집행은 에이전트가 자동 실행하지 않고 상인([이렇게 할게요])과 구청 담당자가 근거를 확인한 뒤 최종 승인합니다.',
    datasets: ['상인 준비 체크리스트', '자치구 전광판 초안'],
    skills: [
      { name: '상인 행동 확정 기록', fn: 'confirm_merchant_action' },
      { name: '전광판 안내 문구 최종 복사·승인', fn: 'approve_signage_draft' },
    ],
    outputs: ['상인 실행 확정 기록', '자치구 승인 완료 리포트'],
    reportTo: '확산 실측·리포트 에이전트 (RP)',
    linkedStep: 'reporter',
    isGate: true,
  },
};

const DIVISIONS: { title: string; subtitle: string; nodes: NodeId[] }[] = [
  { title: '1. 데이터·예측팀', subtitle: '실시간 수집 · 시공간 예측 · 막차/따릉이', nodes: ['collector', 'forecaster', 'transit'] },
  { title: '2. 현장 개입팀', subtitle: '상인 코치 · 역 혼잡 분산 · 야간 상생', nodes: ['coach', 'detour', 'curator'] },
  { title: '3. 검증·성과팀', subtitle: '환각 차단 · 확산 실측 · 사람 승인', nodes: ['guard', 'reporter', 'approval'] },
];

interface Props {
  steps: AgentStepState[];
  running: boolean;
  backendLabel: string;
  alleyName: string;
  usualClose: string;
  reportEventId: string;
  onRun: () => void;
  onOpenTab: (tab: 'map' | 'coach' | 'forecast') => void;
}

export function AgentOrgView({
  steps,
  running,
  backendLabel,
  alleyName,
  usualClose,
  reportEventId,
  onRun,
  onOpenTab,
}: Props) {
  const [selected, setSelected] = useState<NodeId>('orchestrator');
  const stepMap = Object.fromEntries(steps.map((s) => [s.id, s])) as Record<AgentId, AgentStepState>;
  const coachGuard = stepMap.coach?.guard;

  const statusOf = (id: NodeId): { cls: string; label: string } => {
    if (id === 'guard') {
      if (coachGuard) return { cls: coachGuard.ok ? 'done' : 'bad', label: coachGuard.ok ? `게이트 통과 ${coachGuard.passed}/${coachGuard.total}` : '검증 실패' };
      return { cls: 'idle', label: '게이트 대기' };
    }
    if (id === 'approval') return { cls: 'gate', label: '사람 승인 필요' };
    const linked = NODE_META[id].linkedStep;
    const s = linked ? stepMap[linked] : undefined;
    if (!s) return { cls: 'done', label: '운영 가능' };
    if (s.status === 'running') return { cls: 'running', label: '실행 중' };
    if (s.status === 'done') return { cls: 'done', label: s.elapsedMs !== undefined ? `완료 · ${s.elapsedMs}ms` : '운영 가능' };
    return { cls: 'idle', label: '대기 중' };
  };

  const renderNode = (id: NodeId, wide = false) => {
    const meta = NODE_META[id];
    const st = statusOf(id);
    const active = selected === id;
    return (
      <button
        key={id}
        type="button"
        className={`org-node ${wide ? 'wide' : ''} ${meta.isGate ? 'gate' : ''} ${active ? 'selected' : ''} is-${st.cls}`}
        onClick={() => setSelected(id)}
      >
        <div className="org-node-top">
          <span className="org-code" style={{ background: meta.color }}>
            {meta.code}
          </span>
          <div className="org-node-meta">
            <strong>{meta.name}</strong>
            <span>{meta.shortRole}</span>
          </div>
        </div>
        <div className="org-node-foot">
          <span className={`org-pill is-${st.cls}`}>
            <i aria-hidden="true" />
            {st.label}
          </span>
          <span className="org-tier">{meta.isGate ? '게이트 적용' : meta.division}</span>
        </div>
      </button>
    );
  };

  const selMeta = NODE_META[selected];
  const selStep = selMeta.linkedStep ? stepMap[selMeta.linkedStep] : undefined;
  const selStatus = statusOf(selected);

  return (
    <div className="org-wrap">
      {/* 상단 요약 배지 행 (CAP2ALL AI 조직도 패턴) */}
      <div className="org-pills">
        <span className="soft-pill strong">10 에이전트·역할</span>
        <span className="soft-pill">3 전문 조직</span>
        <span className="soft-pill">2 검증·승인 게이트</span>
        <span className="soft-pill">{backendLabel}</span>
        <span className="soft-pill">
          대상: {alleyName} · 마감 {usualClose}
        </span>
      </div>

      {/* 메인 2단: 좌측 3개 전문 조직 트리 + 우측 선택 노드 인스펙터 */}
      <div className="org-grid">
        <section className="bento-card org-canvas" aria-label="AI 에이전트 운영 조직도">
          <div className="bc-head">
            <div>
              <h2>멀티 에이전트 운영 조직도</h2>
              <p>카드를 눌러 각 에이전트의 미션, 연결된 서울 열린데이터, 호출 도구와 실행 결과를 확인하세요.</p>
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={onRun} disabled={running}>
              {running ? '파이프라인 실행 중…' : '전체 파이프라인 실행'}
            </button>
          </div>

          <div className="org-tree">
            {/* 총괄 노드 */}
            <div className="org-row center">{renderNode('orchestrator', true)}</div>
            <div className="org-connector branch" aria-hidden="true" />

            {/* 3개 전문 조직 칼럼 */}
            <div className="org-divisions">
              {DIVISIONS.map((div) => (
                <div key={div.title} className="org-div-col">
                  <div className="org-div-head">
                    <strong>{div.title}</strong>
                    <span>{div.subtitle}</span>
                  </div>
                  <div className="org-div-stack">{div.nodes.map((nid) => renderNode(nid))}</div>
                </div>
              ))}
            </div>
          </div>

          <p className="org-loop-note">
            순환 보정 루프: <strong>RP 확산 실측·리포트</strong>의 실제 행사 오차 결과가 다음 행사 전 <strong>FC 시공간 예측 엔진</strong>으로 되돌아갑니다.
          </p>
        </section>

        {/* 우측 상세 인스펙터 (CAP2ALL 패턴) */}
        <aside className="bento-card org-inspector" aria-label="선택 에이전트 상세">
          <div className="oi-head">
            <span className="org-code lg" style={{ background: selMeta.color }}>
              {selMeta.code}
            </span>
            <div>
              <p className="oi-tier">{selMeta.division}</p>
              <h3>{selMeta.name}</h3>
              <span className={`org-pill is-${selStatus.cls}`}>
                <i aria-hidden="true" />
                {selStatus.label}
              </span>
            </div>
          </div>

          <div className="oi-sec">
            <h4>핵심 미션</h4>
            <p>{selMeta.mission}</p>
          </div>

          <div className="oi-sec">
            <h4>연결 서울 열린데이터 ({selMeta.datasets.length})</h4>
            <div className="oi-ds-tags">
              {selMeta.datasets.map((d) => (
                <span key={d} className="oi-ds">
                  {d}
                </span>
              ))}
            </div>
          </div>

          <div className="oi-sec">
            <h4>보유 스킬 · 도구 ({selMeta.skills.length})</h4>
            <ul className="oi-skills">
              {selMeta.skills.map((sk) => (
                <li key={sk.fn}>
                  <strong>{sk.name}</strong>
                  <span className="mono">{sk.fn}</span>
                </li>
              ))}
            </ul>
          </div>

          {selStep?.summary && (
            <div className="oi-sec">
              <h4>최근 실행 결과</h4>
              <div className="oi-result">
                {selStep.tool && (
                  <p className="oi-tool mono">
                    tool: {selStep.tool}
                    {selStep.elapsedMs !== undefined ? ` (${selStep.elapsedMs}ms)` : ''}
                  </p>
                )}
                <p>{selStep.summary}</p>
              </div>
            </div>
          )}

          <div className="oi-sec">
            <h4>주요 산출물</h4>
            <ul className="oi-out">
              {selMeta.outputs.map((o) => (
                <li key={o}>✓ {o}</li>
              ))}
            </ul>
          </div>

          <div className="oi-sec">
            <h4>직속 보고 라인</h4>
            <p className="caption">{selMeta.reportTo}</p>
          </div>

          <div className="oi-links">
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => onOpenTab('coach')}>
              상인 코치 탭
            </button>
            <button type="button" className="btn btn-quiet btn-sm" onClick={() => onOpenTab('forecast')}>
              역 혼잡·우회
            </button>
            <Link to={`/r/${reportEventId}`} className="btn btn-ghost btn-sm">
              구청 리포트 ›
            </Link>
          </div>
        </aside>
      </div>

      {/* 하단 실행 기록 (하나은행 run.png 스타일) */}
      <section className="bento-card trace-card">
        <div className="bc-head">
          <div>
            <h2>실행 기록</h2>
            <p>
              {alleyName} · 평소 마감 {usualClose} 기준 도구 호출 및 숫자 검증 로그
            </p>
          </div>
          {coachGuard && (
            <span className={`trace-badge ${coachGuard.ok ? 'ok' : 'bad'}`}>
              도구 4개 · {coachGuard.ok ? `숫자 검사 통과 ${coachGuard.passed}/${coachGuard.total}` : '검사 실패'}
            </span>
          )}
        </div>

        <ol className="trace-list">
          {steps.map((s, idx) => (
            <li key={s.id}>
              <span className="trace-num">{idx + 1}.</span>
              {s.tool && <span className="trace-chip mono">{s.tool}</span>}
              <span className="trace-text">
                <strong>{s.name.replace(/^\d+\.\s*/, '')}:</strong> {s.summary ?? '대기 중…'}
              </span>
              {s.elapsedMs !== undefined && <span className="trace-ms num">{s.elapsedMs}ms</span>}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
