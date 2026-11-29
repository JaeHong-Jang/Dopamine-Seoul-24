// 리포트 지표 테스트: 정의대로 계산되는지 작은 손 계산 데이터로 확인
import { describe, expect, it } from 'vitest';
import { alleyPeak, bandSeries, dwellMinutes, peakSpillIndex, spreadRadius, toMin } from '../../lib/analysis';
import type { Band, Cell, EventInfo, Replay } from '../../data/types';
import { eventsFile } from '../../data';
import { eventMetrics } from './metrics';

const cells: Cell[] = [
  { id: 'a', center: [0, 0], distanceM: 0 },
  { id: 'b', center: [0, 0], distanceM: 300 },
  { id: 'c', center: [0, 0], distanceM: 600 },
];
const bands: Band[] = [
  { id: 'b0', label: '0~250m', min: 0, max: 250 },
  { id: 'b1', label: '250~500m', min: 250, max: 500 },
  { id: 'b2', label: '500~750m', min: 500, max: 750 },
];
const event: EventInfo = { id: 'x', name: 'x', date: '2026-01-01', weekday: '토', start: '20:00', end: '21:00' };
// 21:00 종료. 종료 직후(21:00, 21:10)는 행사장 인파라 확산 계산에서 빠진다
const replay: Replay = {
  eventId: 'x',
  times: ['20:50', '21:00', '21:10', '21:20', '21:30'],
  deltaPct: { a: [100, 80, 30, 15, 8], b: [40, 50, 25, 20, 9], c: [10, 12, 9, 14, 4] },
};

describe('리포트 지표', () => {
  it('거리 띠 평균', () => {
    expect(bandSeries(replay, cells, bands)[1].values).toEqual([40, 50, 25, 20, 9]);
  });
  it('확산 최대 시각은 종료 20분 뒤부터 고른다 (21:00의 큰 값은 무시)', () => {
    expect(replay.times[peakSpillIndex(replay, cells, bands, event)!]).toBe('21:20');
  });
  it('확산 반경: 확산 최대 시각에 10% 이상인 가장 바깥 띠의 바깥 경계', () => {
    const r = spreadRadius(replay, cells, bands, event);
    expect(r.atTime).toBe('21:20');
    expect(r.radius).toBe(750);
  });
  it('머문 시간: 0~250m가 20% 아래로 처음 떨어진 때', () => {
    expect(dwellMinutes(replay, cells, bands, event)).toEqual({ min: 20, censored: false });
  });
  it('예시 데이터의 모든 행사에서 계산된다', () => {
    for (const e of eventsFile.past) {
      const m = eventMetrics(e.id)!;
      expect(m.radius.radius).toBeGreaterThan(0);
      expect(m.alleys.length).toBeGreaterThan(0);
    }
  });
});

describe('빈 자료·자정 넘김', () => {
  it('자정 넘은 시각은 다음 날로 센다', () => {
    expect(toMin('00:10')).toBeGreaterThan(toMin('23:50'));
  });
  it('종료 20분 뒤 자료가 없으면 확산 시각·반경은 null', () => {
    const short: Replay = { ...replay, times: replay.times.slice(0, 3), deltaPct: { a: [1, 2, 3], b: [1, 2, 3], c: [1, 2, 3] } };
    expect(peakSpillIndex(short, cells, bands, event)).toBeNull();
    expect(spreadRadius(short, cells, bands, event).radius).toBeNull();
  });
  it('머문 시간이 끝까지 안 떨어지면 "이상"으로 표시한다', () => {
    const stay: Replay = { ...replay, deltaPct: { ...replay.deltaPct, a: [100, 90, 80, 70, 60] } };
    expect(dwellMinutes(stay, cells, bands, event)).toEqual({ min: 30, censored: true });
  });
  it('격자 값이 없는 골목은 null', () => {
    expect(alleyPeak(replay, 'zzz', event)).toBeNull();
  });
});
