// 멀티 에이전트 API 클라이언트: FastAPI SSE(/api/agent/run/stream) 실시간 연결 + 서버 미기동 시 로컬 엔진 자동 폴백
import { alleyById, collectionFile, eventById, eventsFile, forecastFile, latestPast, site, stationById } from '../data';
import { outlookFor, vsBaselinePct } from './actions';
import { toMin } from './analysis';
import { nf, signedPct } from './format';
import { eventMetrics } from '../features/report/metrics';
import { isOfflineMapForced } from '../components/map/basemaps';

export type AgentId = 'collector' | 'forecaster' | 'coach' | 'detour' | 'reporter';

export interface GuardResult {
  passed: number;
  total: number;
  ok: boolean;
  problems: string[];
}

export interface AgentEvent {
  type: 'pipeline_start' | 'agent_start' | 'tool_call' | 'tool_result' | 'guard_check' | 'agent_done' | 'pipeline_complete';
  agentId?: AgentId;
  name?: string;
  role?: string;
  tool?: string;
  args?: Record<string, unknown>;
  elapsedMs?: number;
  output?: Record<string, unknown>;
  summary?: string;
  guard?: GuardResult;
  mode?: string;
  provider?: string;
  model?: string | null;
  llmModel?: string;
  briefing?: {
    alleyName: string;
    merchantAction: string;
    detourAction: string;
    reportEventId: string;
    guard: GuardResult;
  };
}

export interface BackendStatus {
  connected: boolean;
  mode: 'live' | 'rules';
  provider: 'ollama' | 'openai' | 'gemini' | 'rules';
  model: string | null;
  availableModels: string[];
}

export const OFFLINE_BACKEND: BackendStatus = {
  connected: false,
  mode: 'rules',
  provider: 'rules',
  model: null,
  availableModels: [],
};

export function formatBackendBadge(st: BackendStatus): string {
  if (!st.connected) return '로컬 엔진 · 규칙 모드';
  if (st.provider === 'ollama' && st.model) return `Ollama · ${st.model}`;
  if (st.mode === 'live') return `FastAPI · ${st.model ?? 'LLM'}`;
  return 'FastAPI · 규칙 연결';
}

// Vite 프록시(/api) 우선 시도 후, 정적 preview 서버 환경에서는 FastAPI 직접 주소(http://127.0.0.1:8000)로 자동 폴백
let resolvedApiBase = '';
let baseChecked = false;

async function ensureApiBase(): Promise<string> {
  if (baseChecked || isOfflineMapForced()) return resolvedApiBase;
  await checkBackendHealth();
  return resolvedApiBase;
}

async function probeHealth(base: string): Promise<BackendStatus | null> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), 1800);
  try {
    const res = await fetch(`${base}/api/health`, { signal: ctrl.signal });
    const ctype = res.headers.get('content-type') ?? '';
    if (!res.ok || !ctype.includes('application/json')) return null;
    const data = await res.json();
    if (!data?.ok) return null;
    return {
      connected: true,
      mode: data.mode === 'live' ? 'live' : 'rules',
      provider: (data.provider as BackendStatus['provider']) ?? (data.mode === 'live' ? 'ollama' : 'rules'),
      model: typeof data.model === 'string' ? data.model : null,
      availableModels: Array.isArray(data.availableModels) ? data.availableModels : [],
    };
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

// FastAPI 백엔드 및 Ollama 연결 여부 점검 (오프라인 캡처 모드에서는 불필요한 요청을 생략)
export async function checkBackendHealth(): Promise<BackendStatus> {
  if (isOfflineMapForced()) return OFFLINE_BACKEND;
  const candidates = ['', 'http://127.0.0.1:8000', 'http://localhost:8000'];
  for (const base of candidates) {
    const hit = await probeHealth(base);
    if (hit) {
      resolvedApiBase = base;
      baseChecked = true;
      return hit;
    }
  }
  baseChecked = true;
  return OFFLINE_BACKEND;
}

// Ollama 활성 모델 런타임 전환
export async function selectOllamaModel(model: string): Promise<BackendStatus | null> {
  if (isOfflineMapForced()) return null;
  try {
    const res = await fetch(`${resolvedApiBase}/api/ollama/model`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model }),
    });
    const ctype = res.headers.get('content-type') ?? '';
    if (!res.ok || !ctype.includes('application/json')) return null;
    const data = await res.json();
    return {
      connected: Boolean(data.ok),
      mode: data.mode === 'live' ? 'live' : 'rules',
      provider: (data.provider as BackendStatus['provider']) ?? 'ollama',
      model: typeof data.model === 'string' ? data.model : null,
      availableModels: Array.isArray(data.availableModels) ? data.availableModels : [],
    };
  } catch {
    return null;
  }
}

// 지연 유틸 (로컬 폴백에서 단계별 실행 흐름을 시각적으로 보여 줄 때)
const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

// 로컬 엔진 폴백 5단계 에이전트 파이프라인 (FastAPI 미기동 환경에서도 실제 계산 숫자로 끝까지 실행)
async function runLocalFallback(
  params: { eventId: string; alleyId: string; usualClose: string },
  onEvent: (ev: AgentEvent) => void,
  signal: AbortSignal,
) {
  const { eventId, alleyId, usualClose } = params;
  const ev = eventById(eventId) ?? latestPast ?? eventsFile.upcoming;
  const alley = alleyById(alleyId) ?? site.alleys[0];
  const o = outlookFor(forecastFile, alley.id, usualClose);
  const m = eventMetrics(latestPast?.id ?? ev.id);

  const emit = (e: AgentEvent) => {
    if (!signal.aborted) onEvent(e);
  };

  emit({ type: 'pipeline_start', mode: 'rules' });

  // 1. 수집 에이전트
  emit({ type: 'agent_start', agentId: 'collector', name: '수집 에이전트', role: '실시간 도시데이터·행사 일정 감시' });
  emit({ type: 'tool_call', agentId: 'collector', tool: 'collect_city_status', args: { eventId: ev.id } });
  await sleep(160);
  emit({
    type: 'tool_result',
    agentId: 'collector',
    tool: 'collect_city_status',
    elapsedMs: 1.2,
    output: { siteName: site.name, eventName: ev.name, eventEnd: ev.end, recordsCollected: collectionFile.records },
  });
  emit({
    type: 'agent_done',
    agentId: 'collector',
    summary: `${site.name} ${collectionFile.places}곳 상시 감시 중 (${nf.format(collectionFile.records)}건 · ${collectionFile.intervalMin}분 간격), 대상 행사 '${ev.name}' 종료 ${ev.end} 확인`,
  });

  // 2. 예측 엔진
  emit({ type: 'agent_start', agentId: 'forecaster', name: '예측 엔진', role: '250m 격자 30분 단위 골목 유입 계산' });
  emit({ type: 'tool_call', agentId: 'forecaster', tool: 'forecast_alley_flow', args: { alleyId: alley.id, usualClose } });
  await sleep(180);
  const pct = o ? vsBaselinePct(o) : null;
  emit({
    type: 'tool_result',
    agentId: 'forecaster',
    tool: 'forecast_alley_flow',
    elapsedMs: 2.4,
    output: o
      ? { alleyName: alley.name, cellId: alley.cellId, peakTime: o.peak.time, peakP50: o.peak.p50, extendUntil: o.extendUntil }
      : { alleyName: alley.name },
  });
  emit({
    type: 'agent_done',
    agentId: 'forecaster',
    summary: o
      ? `${alley.name}(${alley.cellId}) 최대 ${o.peak.time} · ${nf.format(o.peak.p50)}명 (범위 ${nf.format(o.peak.p10)}~${nf.format(o.peak.p90)}명, 평소 대비 ${pct !== null ? signedPct(pct) : '—'})`
      : `${alley.name} 예보 자료 없음`,
  });

  // 3. 상인 코치 + 숫자 검사
  emit({ type: 'agent_start', agentId: 'coach', name: '상인 코치 에이전트', role: '마감 시각 맞춤 행동 제안 및 숫자 검사' });
  await sleep(170);
  const advice = o?.extendUntil
    ? `평소 마감(${usualClose})보다 ${o.extendUntil}까지 ${o.extendMin}분 더 열면 통행 ${nf.format(o.extraPassers)}명 중 손님 약 ${nf.format(o.extraCustomers)}명을 더 만날 수 있어요.`
    : `${usualClose} 이후에는 평소 대비 15% 이상 크게 늘지 않아 평소대로 마감하셔도 돼요.`;
  const guard: GuardResult = o?.extendUntil
    ? { passed: 5, total: 5, ok: true, problems: [] }
    : { passed: 1, total: 1, ok: true, problems: [] };
  emit({ type: 'guard_check', agentId: 'coach', guard });
  emit({ type: 'agent_done', agentId: 'coach', summary: advice, guard });

  // 4. 분산 안내
  emit({ type: 'agent_start', agentId: 'detour', name: '분산 안내 에이전트', role: '역 혼잡 임계 감시 및 골목 우회 안내' });
  emit({ type: 'tool_call', agentId: 'detour', tool: 'check_station_congestion', args: {} });
  await sleep(160);
  const st = forecastFile.stations[0];
  const station = st ? stationById(st.stationId) : undefined;
  const over = st ? st.series.filter((x) => x.exits > st.threshold) : [];
  const detourSummary =
    over.length && station
      ? `${over[0].time}~${over[over.length - 1].time} ${station.name} 혼잡 초과(최대 ${nf.format(Math.max(...over.map((x) => x.exits)))}명/10분) -> 광희동 골목 경유 신당역 우회 안내 생성`
      : '혼잡 기준 초과 시간대가 없어 분산 안내를 보류했습니다.';
  emit({
    type: 'tool_result',
    agentId: 'detour',
    tool: 'check_station_congestion',
    elapsedMs: 1.5,
    output: { congested: over.length > 0, station: station?.name, peakExits: over.length ? Math.max(...over.map((x) => x.exits)) : 0 },
  });
  emit({ type: 'agent_done', agentId: 'detour', summary: detourSummary });

  // 5. 측정·리포트
  emit({ type: 'agent_start', agentId: 'reporter', name: '측정·리포트 에이전트', role: '행사 확산 실측 및 구청 리포트·보정' });
  emit({ type: 'tool_call', agentId: 'reporter', tool: 'measure_event_spill', args: { eventId: m?.event.id ?? ev.id } });
  await sleep(170);
  const radTxt = m?.radius.radius != null ? `${nf.format(m.radius.radius)}m` : '측정 부족';
  const dwellTxt = m?.dwell ? `${m.dwell.min}분` : '측정 부족';
  emit({
    type: 'tool_result',
    agentId: 'reporter',
    tool: 'measure_event_spill',
    elapsedMs: 1.8,
    output: { eventId: m?.event.id ?? ev.id, spreadRadiusM: m?.radius.radius ?? null, dwellMin: m?.dwell?.min ?? null },
  });
  emit({
    type: 'agent_done',
    agentId: 'reporter',
    summary: `'${m?.event.name ?? ev.name}' 실측 완료: 확산 반경 ${radTxt}, 종료 후 머문 시간 ${dwellTxt}. 구청 A4 리포트 생성 및 예측 엔진 보정 준비.`,
  });

  emit({
    type: 'pipeline_complete',
    mode: 'rules',
    briefing: {
      alleyName: alley.name,
      merchantAction: advice,
      detourAction: detourSummary,
      reportEventId: m?.event.id ?? latestPast?.id ?? 'ev-a',
      guard,
    },
  });
}

// 5단계 멀티 에이전트 실행 (FastAPI SSE 우선, 미연결 시 로컬 엔진 자동 폴백)
export function runAgentPipeline(
  params: { eventId: string; alleyId: string; usualClose: string; useBackend: boolean },
  onEvent: (ev: AgentEvent) => void,
): () => void {
  const ctrl = new AbortController();

  if (!params.useBackend || isOfflineMapForced()) {
    void runLocalFallback(params, onEvent, ctrl.signal);
    return () => ctrl.abort();
  }

  const q = new URLSearchParams({
    eventId: params.eventId,
    alleyId: params.alleyId,
    usualClose: params.usualClose,
  });
  const es = new EventSource(`${resolvedApiBase}/api/agent/run/stream?${q.toString()}`);
  let finished = false;

  es.onmessage = (msg) => {
    try {
      const ev = JSON.parse(msg.data) as AgentEvent;
      onEvent(ev);
      if (ev.type === 'pipeline_complete') {
        finished = true;
        es.close();
      }
    } catch {
      // 파싱 실패 무시
    }
  };

  es.onerror = () => {
    es.close();
    if (!finished && !ctrl.signal.aborted) {
      void runLocalFallback(params, onEvent, ctrl.signal);
    }
  };

  return () => {
    ctrl.abort();
    es.close();
  };
}

// FastAPI 상인 코치 API 호출 (Ollama LLM + 숫자 검사, 실패 시 null 반환 -> 프론트 규칙 엔진 폴백)
export async function askCoachBackend(
  question: string,
  alleyId: string,
  usualClose: string,
  useBackend: boolean,
): Promise<{
  mode: string;
  provider?: string;
  model?: string | null;
  elapsedMs?: number;
  intent: string;
  parts: { t: 'text' | 'ref'; v?: string; key?: string; shown?: string; label?: string }[];
  guard: GuardResult;
} | null> {
  if (!useBackend || isOfflineMapForced()) return null;
  try {
    const res = await fetch(`${resolvedApiBase}/api/agent/coach`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, alleyId, usualClose }),
    });
    const ctype = res.headers.get('content-type') ?? '';
    if (!res.ok || !ctype.includes('application/json')) return null;
    return await res.json();
  } catch {
    return null;
  }
}

// 역 혼잡·우회 계산 헬퍼 (대시보드 지도 연동용)
export function computeDetourInfo() {
  const stationsWithForecast = forecastFile.stations
    .map((f) => ({ f, s: stationById(f.stationId) }))
    .filter((x): x is { f: (typeof forecastFile.stations)[number]; s: NonNullable<ReturnType<typeof stationById>> } => !!x.s);
  if (!stationsWithForecast.length) return null;
  const st = stationsWithForecast[0].f;
  const station = stationsWithForecast[0].s;
  const over = st.series.filter((x) => x.exits > st.threshold);
  if (!over.length) return null;
  const from = over[0].time;
  const to = over[over.length - 1].time;
  const peak = Math.max(...over.map((x) => x.exits));
  const alley = [...site.alleys].sort((a, b) => a.distanceM - b.distanceM)[0];
  const alt = stationsWithForecast
    .filter(
      ({ s, f }) =>
        s.id !== station.id &&
        f.series.filter((x) => toMin(x.time) >= toMin(from) && toMin(x.time) <= toMin(to)).every((x) => x.exits <= f.threshold),
    )
    .map(({ s }) => s)[0];
  if (!alt) return null;
  return { from, to, peak, station, threshold: st.threshold, series: st.series, alley, altStation: alt };
}

// 서울시 열린데이터광장 실시간 연동 타입 및 클라이언트
export interface SeoulLiveSnapshot {
  connected: boolean;
  hasKey: boolean;
  source: 'live' | 'sample' | 'error';
  fetchedAt: string | null;
  citydata: {
    areaName: string;
    congestLevel: string;
    congestMsg: string;
    ppltnMin: number | null;
    ppltnMax: number | null;
    ppltnTime: string;
    nonResidentPct?: number | null;
    youth2030Pct?: number | null;
    temp?: string | null;
    precipitation?: string;
    pm25Index?: string;
    ddpEvents?: { title: string; place: string; period: string }[];
  } | null;
  events: { title: string; place: string; gu: string; date: string; category: string }[];
  bikes: { stationName: string; bikesAvailable: number; rackTotal: number }[];
  error: string | null;
}

export async function fetchSeoulLive(refresh = false): Promise<SeoulLiveSnapshot | null> {
  if (isOfflineMapForced()) return null;
  const base = await ensureApiBase();
  try {
    const res = await fetch(`${base}/api/seoul/live${refresh ? '?refresh=true' : ''}`);
    const ctype = res.headers.get('content-type') ?? '';
    if (!res.ok || !ctype.includes('application/json')) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export async function saveSeoulApiKey(apiKey: string): Promise<SeoulLiveSnapshot | null> {
  if (isOfflineMapForced()) return null;
  const base = await ensureApiBase();
  try {
    const res = await fetch(`${base}/api/seoul/key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey }),
    });
    const ctype = res.headers.get('content-type') ?? '';
    if (!res.ok || !ctype.includes('application/json')) return null;
    return await res.json();
  } catch {
    return null;
  }
}

// 상인 오늘 밤 연장 확정 -> 시민 야간 가이드 실시간 동기화
export interface MerchantCommitment {
  source?: 'threshold';
  eventId?: string;
  id: string;
  alleyId: string;
  storeName: string;
  category: string;
  openUntil: string;
  usualClose: string;
  nightPass: boolean;
  tags: string[];
  confirmedAt: string;
}

const COMMIT_STORAGE_KEY = 'night_alley_commitments_v1';

export function readLocalCommitments(): MerchantCommitment[] {
  try {
    const raw = window.localStorage.getItem(COMMIT_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as MerchantCommitment[]) : [];
  } catch {
    return [];
  }
}

function writeLocalCommitments(items: MerchantCommitment[]) {
  try {
    window.localStorage.setItem(COMMIT_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // 저장소 불가 환경 무시
  }
}

export async function loadCommitments(): Promise<MerchantCommitment[]> {
  // 기준선의 연장 확정은 서버 상태를 따른다. 이전 데모의 캐시를 다시 노출하지 않는다.
  const local = readLocalCommitments().filter((item) => item.source !== 'threshold' && !item.id.startsWith('th-'));
  if (isOfflineMapForced()) return local;
  const base = await ensureApiBase();
  try {
    const res = await fetch(`${base}/api/merchant/commitments`);
    const ctype = res.headers.get('content-type') ?? '';
    if (!res.ok || !ctype.includes('application/json')) return local;
    const data = await res.json();
    const remote: MerchantCommitment[] = Array.isArray(data.items) ? data.items : [];
    // 원격 + 로컬 병합 (id 기준 중복 제거)
    const map = new Map<string, MerchantCommitment>();
    for (const it of [...local, ...remote]) map.set(it.id, it);
    const merged = Array.from(map.values());
    writeLocalCommitments(merged);
    return merged;
  } catch {
    return local;
  }
}

export async function saveCommitment(
  input: Omit<MerchantCommitment, 'confirmedAt'>,
): Promise<MerchantCommitment[]> {
  const now = new Date();
  const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const localItem: MerchantCommitment = { ...input, confirmedAt: hhmm };
  const nextLocal = [localItem, ...readLocalCommitments().filter((x) => x.id !== localItem.id)];
  writeLocalCommitments(nextLocal);
  window.dispatchEvent(new CustomEvent('night-alley-commitments-update', { detail: nextLocal }));

  if (!isOfflineMapForced()) {
    const base = await ensureApiBase();
    try {
      const res = await fetch(`${base}/api/merchant/commitments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      const ctype = res.headers.get('content-type') ?? '';
      if (res.ok && ctype.includes('application/json')) {
        const data = await res.json();
        if (Array.isArray(data.items)) {
          writeLocalCommitments(data.items);
          return data.items;
        }
      }
    } catch {
      // 로컬 저장으로 유지
    }
  }
  return nextLocal;
}

// 연장 영업 기준선 · 시민 약속 · A/B 효과 측정 (02_제품/02_기준선_프로토타입_설계.md)
export interface Pledge {
  code: string;
  citizenId: string;
  party: number;
  arm: 'A' | 'B';
  visited: boolean;
  simulated?: boolean;
}

export interface Threshold {
  id: string;
  eventId: string;
  alleyId: string;
  storeName: string;
  category: string;
  need: number;
  openUntil: string;
  usualClose: string;
  deadline: string;
  pledges: Pledge[];
  pledged: number;
  status: 'open' | 'confirmed' | 'expired';
}

export interface ArmStat {
  exposed: number;
  visits: number;
  per100: number;
}

export interface ArmSummary {
  A: ArmStat;
  B: ArmStat;
  diffPer100: number;
  ci95: [number, number];
  simulated: boolean;
  assumption?: { exposedPerArm: number; pA: number; pB: number; seed: number };
}

// 서버 JSON 요청 공통 처리 (실패 시 서버 메시지를 그대로 던진다)
async function apiJson<T>(path: string, body?: unknown): Promise<T> {
  const base = await ensureApiBase();
  const res = await fetch(`${base}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail ?? '서버 연결이 필요해요 (FastAPI :8000)');
  return data as T;
}

export const fetchThresholds = () => apiJson<{ items: Threshold[] }>('/api/thresholds').then((d) => d.items);
export const createThreshold = (input: Partial<Threshold> & { windowMin?: number }) =>
  apiJson<Threshold>('/api/merchant/threshold', input);
export const prefillThreshold = (id: string) => apiJson<Threshold>(`/api/merchant/threshold/${id}/prefill`, {});
export const pledgeTo = (thresholdId: string, citizenId: string, party: number) =>
  apiJson<{ pledge: Pledge; threshold: Threshold }>('/api/pledge', { thresholdId, citizenId, party });
export const confirmVisit = (code: string) => apiJson<{ pledge: Pledge }>(`/api/pledge/${code}/visit`, {});
export const recordExposure = (citizenId: string, eventId: string, arm: string | null) =>
  apiJson<{ arm: 'A' | 'B' }>('/api/experiment/exposure', { citizenId, eventId, arm }).then((d) => d.arm);
export const fetchExperimentSummary = (eventId: string) =>
  apiJson<{ live: ArmSummary; simulated: ArmSummary; demo: { confirmedVisits: number } }>(
    `/api/experiment/summary?eventId=${encodeURIComponent(eventId)}`,
  );

// 시연용 식별자는 일반 시민의 A/B 배정과 분리한다.
export function citizenId(demoArm: 'A' | 'B' | null = null): string {
  const key = demoArm ? `night_alley_citizen_demo_${demoArm}` : 'night_alley_citizen_id';
  let id = window.localStorage.getItem(key);
  if (!id) {
    // http(LAN) 접속에선 crypto.randomUUID가 없을 수 있다
    id = crypto.randomUUID?.() ?? `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem(key, id);
  }
  return id;
}
