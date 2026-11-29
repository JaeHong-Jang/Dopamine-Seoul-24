// 예보에서 상인 권장 행동을 계산한다. 화면과 코치, 숫자 검사가 모두 이 결과를 쓴다.
import type { ForecastFile, Slot } from '../data/types';
import { toMin } from './analysis';

const SLOT_MIN = 30;
const LIFT = 1.15; // 평소보다 15% 이상 많으면 "늘어난다"로 본다

// 분 → HH:MM (24시 넘으면 다음 날 시각으로)
const fmt = (min: number) => {
  const m = min % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

export interface AlleyOutlook {
  alleyId: string;
  series: Slot[];
  riseFrom: string | null; // 평소보다 늘기 시작하는 시각
  peak: Slot; // 통행이 가장 많은 30분
  peakEnd: string; // 그 30분이 끝나는 시각
  extendUntil: string | null; // 평소 마감 뒤 연장 권장 시각
  extendMin: number; // 연장 시간(분)
  extraPassers: number; // 연장 시간 동안 지나갈 예상 인원 (p50 합)
  extraPassersP10: number; // 보수적 하한 (p10 합)
  extraPassersP90: number; // 상한 (p90 합)
  extraCustomers: number; // 위 인원 × 전환율 (가정)
  extraCustomersP10: number;
  extraCustomersP90: number;
  totalP50: number; // 예보 구간 전체 예상 통행 합
  totalBaseline: number; // 같은 시간 평소 합
}

// 평소보다 뚜렷하게 많은 30분인지 (0명끼리 비교는 늘어난 것으로 보지 않는다)
const lifted = (s: Slot) => s.p50 > 0 && s.p50 >= s.baseline * LIFT;

// 골목 하나의 오늘 밤 전망. usualCloseOverride를 넘기면 내 가게 마감 시각 기준으로 다시 계산한다
export function outlookFor(forecast: ForecastFile, alleyId: string, usualCloseOverride?: string): AlleyOutlook | null {
  const entry = forecast.alleys.find((a) => a.alleyId === alleyId);
  if (!entry || !entry.series.length) return null;
  const series = [...entry.series].sort((a, b) => toMin(a.time) - toMin(b.time));
  const rise = series.find(lifted);
  const peak = series.reduce((a, b) => (b.p50 > a.p50 ? b : a));
  const closeMin = toMin(usualCloseOverride ?? forecast.assumptions.usualClose);
  // 평소 마감 직후부터 끊기지 않고 이어지는 "늘어난" 구간만 연장 대상으로 본다
  const contiguous: Slot[] = [];
  for (const s of series.filter((x) => toMin(x.time) >= closeMin)) {
    if (!lifted(s)) break;
    contiguous.push(s);
  }
  const extraPassers = contiguous.reduce((acc, s) => acc + s.p50, 0);
  const extraPassersP10 = contiguous.reduce((acc, s) => acc + s.p10, 0);
  const extraPassersP90 = contiguous.reduce((acc, s) => acc + s.p90, 0);
  const extendEnd = contiguous.length ? toMin(contiguous[contiguous.length - 1].time) + SLOT_MIN : null;
  return {
    alleyId,
    series,
    riseFrom: rise ? rise.time : null,
    peak,
    peakEnd: fmt(toMin(peak.time) + SLOT_MIN),
    extendUntil: extendEnd === null ? null : fmt(extendEnd),
    extendMin: extendEnd === null ? 0 : extendEnd - closeMin,
    extraPassers,
    extraPassersP10,
    extraPassersP90,
    extraCustomers: Math.round(extraPassers * forecast.assumptions.conversion),
    extraCustomersP10: Math.round(extraPassersP10 * forecast.assumptions.conversion),
    extraCustomersP90: Math.round(extraPassersP90 * forecast.assumptions.conversion),
    totalP50: series.reduce((acc, s) => acc + s.p50, 0),
    totalBaseline: series.reduce((acc, s) => acc + s.baseline, 0),
  };
}

// 평소 대비 증감(%) — 평소 값이 0이면 계산하지 않는다
export const vsBaselinePct = (o: AlleyOutlook) =>
  o.totalBaseline > 0 ? Math.round(((o.totalP50 - o.totalBaseline) / o.totalBaseline) * 100) : null;
