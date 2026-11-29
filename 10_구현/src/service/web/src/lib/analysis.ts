// 다시 보기·리포트용 계산: 거리 띠별 평균 증감, 확산 반경, 머문 시간
import type { Band, Cell, EventInfo, Replay } from '../data/types';

// 밤 기준 분: 정오 전 시각(00:00~11:59)은 다음 날로 보고 24시간을 더한다 (자정 넘는 행사 대비)
export const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  const v = h * 60 + m;
  return v < 12 * 60 ? v + 24 * 60 : v;
};

// 거리 띠에 속하는 격자인지
const inBand = (cell: Cell, band: Band) =>
  cell.distanceM >= band.min && (band.max === null || cell.distanceM < band.max);

export interface BandRow {
  band: Band;
  values: number[];
}

// 띠별로 시각마다 평균 증감(%)을 낸다. 값이 없는 격자는 빼고, 격자가 하나도 없는 띠는 결과에서 뺀다
export function bandSeries(replay: Replay, cells: Cell[], bands: Band[]): BandRow[] {
  return bands
    .map((band) => {
      const members = cells.filter((c) => inBand(c, band) && replay.deltaPct[c.id]);
      if (!members.length) return null;
      const values = replay.times.map((_, i) => {
        const sum = members.reduce((acc, c) => acc + replay.deltaPct[c.id][i], 0);
        return Math.round((sum / members.length) * 10) / 10;
      });
      return { band, values };
    })
    .filter((x): x is BandRow => x !== null);
}

// 거리 띠 찾기: 시작 거리로 (예: 0, 250, 500), 끝이 열린 띠는 'open'
export const bandAt = (rows: BandRow[], min: number | 'open') =>
  rows.find((r) => (min === 'open' ? r.band.max === null : r.band.min === min));

// 행사장 인파가 빠지기 시작한 뒤를 "확산"으로 본다: 종료 후 이 분 이전은 행사장 인파 자체라 뺀다
export const SPILL_START_MIN = 20;

// 종료 20분 뒤부터 골목 확산이 가장 큰 시각(250~750m 띠 평균이 최대인 시각). 해당 시각이 없으면 null
export function peakSpillIndex(replay: Replay, cells: Cell[], bands: Band[], event: EventInfo): number | null {
  const outer = bandSeries(replay, cells, bands).filter((r) => r.band.min >= 250 && r.band.max !== null && r.band.max <= 750);
  if (!outer.length) return null;
  const from = toMin(event.end) + SPILL_START_MIN;
  let best: number | null = null;
  let bestVal = -Infinity;
  replay.times.forEach((t, i) => {
    if (toMin(t) < from) return;
    const v = outer.reduce((acc, s) => acc + s.values[i], 0) / outer.length;
    if (v > bestVal) {
      bestVal = v;
      best = i;
    }
  });
  return best;
}

// 확산 반경: 확산 최대 시각에 행사장부터 끊기지 않고 기준(%) 이상인 띠의 바깥 경계. 측정 구간이 없으면 null
export function spreadRadius(replay: Replay, cells: Cell[], bands: Band[], event: EventInfo, thresholdPct = 10) {
  const i = peakSpillIndex(replay, cells, bands, event);
  if (i === null) return { radius: null, atTime: null, thresholdPct };
  const rows = bandSeries(replay, cells, bands).sort((a, b) => a.band.min - b.band.min);
  let radius = 0;
  for (const r of rows) {
    if (r.values[i] < thresholdPct || r.band.max === null) break;
    radius = r.band.max;
  }
  return { radius, atTime: replay.times[i], thresholdPct };
}

// 머문 시간: 종료 후 0~250m 띠 증감이 기준(%) 아래로 처음 떨어질 때까지의 분.
// 끝까지 안 떨어지면 censored=true ("N분 이상"), 종료 후 자료가 없으면 null
export function dwellMinutes(replay: Replay, cells: Cell[], bands: Band[], event: EventInfo, thresholdPct = 20) {
  const inner = bandAt(bandSeries(replay, cells, bands), 0);
  const endMin = toMin(event.end);
  const after = replay.times.map((t, i) => ({ m: toMin(t), i })).filter((x) => x.m >= endMin);
  if (!inner || !after.length) return null;
  for (const { m, i } of after) {
    if (inner.values[i] < thresholdPct) return { min: m - endMin, censored: false };
  }
  return { min: after[after.length - 1].m - endMin, censored: true };
}

// 골목 격자의 종료 후 최대 증감(%)과 그 시각. 종료 후 자료나 격자 값이 없으면 null
export function alleyPeak(replay: Replay, cellId: string, event: EventInfo) {
  const series = replay.deltaPct[cellId];
  if (!series) return null;
  const endMin = toMin(event.end);
  let bestI = -1;
  for (let i = 0; i < replay.times.length; i++) {
    if (toMin(replay.times[i]) < endMin || !Number.isFinite(series[i])) continue;
    if (bestI < 0 || series[i] > series[bestI]) bestI = i;
  }
  return bestI < 0 ? null : { value: Math.round(series[bestI]), time: replay.times[bestI] };
}
