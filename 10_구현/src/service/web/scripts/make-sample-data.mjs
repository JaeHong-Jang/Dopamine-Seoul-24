// 화면 개발용 예시 데이터를 만든다. 실제 측정값이 아니다.
// 파이프라인(10_구현/src/pipeline)이 같은 형식의 파일을 src/data/json/에 쓰면 이 파일은 필요 없어진다.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'data', 'json');
mkdirSync(OUT, { recursive: true });

// 같은 입력이면 같은 값이 나오는 난수 (시드 고정)
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const rand = rng(20261129);
const noise = (amp) => (rand() * 2 - 1) * amp;
const round1 = (v) => Math.round(v * 10) / 10;

// 좌표 변환: 행사장 기준 미터 오프셋 ↔ 경위도 (서울 위도 근사)
const VENUE = { name: 'DDP 행사장', lngLat: [127.0092, 37.5665] };
const M_PER_DEG_LAT = 111320;
const M_PER_DEG_LNG = 111320 * Math.cos((37.5665 * Math.PI) / 180);
const toLngLat = (dx, dy) => [
  +(VENUE.lngLat[0] + dx / M_PER_DEG_LNG).toFixed(6),
  +(VENUE.lngLat[1] + dy / M_PER_DEG_LAT).toFixed(6),
];
const toMeters = ([lng, lat]) => [
  (lng - VENUE.lngLat[0]) * M_PER_DEG_LNG,
  (lat - VENUE.lngLat[1]) * M_PER_DEG_LAT,
];

// 시범지: 역 위치는 지도 확인용 근사값, 골목 이름은 실제 지명, 숫자는 모두 예시
const stations = [
  { id: 'st-ddp', name: '동대문역사문화공원역', lngLat: [127.0079, 37.5651] },
  { id: 'st-dongdaemun', name: '동대문역', lngLat: [127.0098, 37.5714] },
  { id: 'st-sindang', name: '신당역', lngLat: [127.0177, 37.5656] },
];
const alleys = [
  { id: 'al-gwanghui', name: '광희동 골목', lngLat: [127.0058, 37.5650] },
  { id: 'al-sindang', name: '신당동 떡볶이골목', lngLat: [127.0163, 37.5639] },
  { id: 'al-jangchung', name: '장충동 골목', lngLat: [127.0081, 37.5597] },
  { id: 'al-changsin', name: '창신동 골목', lngLat: [127.0123, 37.5733] },
];

// 250m 격자 11×11 (행사장 중심 반경 약 1.4km)
const CELL = 250;
const N = 5;
const cells = [];
for (let r = -N; r <= N; r++) {
  for (let c = -N; c <= N; c++) {
    const dx = c * CELL;
    const dy = -r * CELL;
    cells.push({
      id: `S${String(r + N).padStart(2, '0')}${String(c + N).padStart(2, '0')}`,
      center: toLngLat(dx, dy),
      distanceM: Math.round(Math.hypot(dx, dy)),
      dx,
      dy,
    });
  }
}
// 각 골목·역에 가장 가까운 격자를 붙인다
const nearestCell = (lngLat) => {
  const [x, y] = toMeters(lngLat);
  return cells.reduce((best, cell) =>
    Math.hypot(cell.dx - x, cell.dy - y) < Math.hypot(best.dx - x, best.dy - y) ? cell : best,
  ).id;
};
for (const a of alleys) {
  a.cellId = nearestCell(a.lngLat);
  a.distanceM = Math.round(Math.hypot(...toMeters(a.lngLat)));
}
for (const s of stations) s.cellId = nearestCell(s.lngLat);

// 점 (x,y)에서 선분 (0,0)-(sx,sy)까지 거리: 행사장 → 역 이동 흐름 표현용
function distToSegment(x, y, sx, sy) {
  const t = Math.max(0, Math.min(1, (x * sx + y * sy) / (sx * sx + sy * sy)));
  return Math.hypot(x - t * sx, y - t * sy);
}

// 10분 단위 시각 목록 19:00~23:50
const times = [];
for (let m = 19 * 60; m < 24 * 60; m += 10) {
  times.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
}
const toMin = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

// 평소 같은 요일·시간대 인원 (격자별 기준값)
const baseline = Object.fromEntries(
  cells.map((cell) => {
    let base = 260 + 820 * Math.exp(-cell.distanceM / 650);
    for (const s of stations) {
      const [x, y] = toMeters(s.lngLat);
      base += 400 * Math.exp(-Math.hypot(cell.dx - x, cell.dy - y) / 220);
    }
    return [cell.id, Math.round(base * (1 + noise(0.08)))];
  }),
);

// 행사 하나의 격자별 증감(%) 시계열을 만든다
function simulateEvent({ endTime, venueBoost, flowBoost, alleyBoost }) {
  const end = toMin(endTime);
  const stationVecs = stations.map((s) => toMeters(s.lngLat));
  const deltaPct = cells.map((cell) =>
    times.map((t) => {
      const tau = toMin(t) - end; // 종료 후 분
      let d = 0;
      // 행사 중: 행사장 근처에 몰림, 종료 후 30분 동안 빠짐
      const venueShape = tau < 0 ? 1 : Math.exp(-tau / 22);
      const ramp = Math.min(1, (toMin(t) - (end - 120)) / 60);
      d += venueBoost * Math.max(0, ramp) * venueShape * Math.exp(-cell.distanceM / 230);
      // 종료 직후: 역으로 가는 길에 짧게 몰림
      if (tau >= 0) {
        const wave = Math.exp(-((tau - 15) ** 2) / (2 * 12 ** 2));
        const nearLine = Math.max(
          ...stationVecs.map(([sx, sy]) => Math.exp(-distToSegment(cell.dx, cell.dy, sx, sy) / 120)),
        );
        d += flowBoost * wave * nearLine;
        // 골목으로 번지는 몫: 거리가 멀수록 빠르게 줄어든다
        const spill = Math.exp(-((tau - 35) ** 2) / (2 * 28 ** 2));
        d += alleyBoost * spill * Math.exp(-cell.distanceM / 380);
      }
      return round1(d + noise(2.5));
    }),
  );
  return deltaPct;
}

const events = [
  {
    id: 'ev-a',
    name: 'DDP 야간 행사 A',
    date: '2026-11-21',
    weekday: '토',
    start: '19:30',
    end: '21:00',
    params: { venueBoost: 210, flowBoost: 85, alleyBoost: 34 },
  },
  {
    id: 'ev-b',
    name: 'DDP 야간 행사 B',
    date: '2026-11-14',
    weekday: '토',
    start: '19:00',
    end: '20:40',
    params: { venueBoost: 140, flowBoost: 60, alleyBoost: 22 },
  },
];

const BANDS = [
  { id: 'b0', label: '0~250m', min: 0, max: 250 },
  { id: 'b1', label: '250~500m', min: 250, max: 500 },
  { id: 'b2', label: '500~750m', min: 500, max: 750 },
  { id: 'b3', label: '750~1,000m', min: 750, max: 1000 },
  { id: 'b4', label: '1,000m 이상', min: 1000, max: Infinity },
];

const replays = {};
for (const ev of events) {
  const deltaPct = simulateEvent({ endTime: ev.end, ...ev.params });
  replays[ev.id] = { eventId: ev.id, times, deltaPct: Object.fromEntries(cells.map((c, i) => [c.id, deltaPct[i]])) };
  delete ev.params;
}

// 다가오는 행사 예보: 골목별 30분 단위 통행 인원 (p10/p50/p90, 평소 토요일)
const upcoming = { id: 'ev-c', name: 'DDP 야간 행사 C', date: '2026-12-05', weekday: '토', start: '19:30', end: '21:00' };
const slots = [];
for (let m = 19 * 60; m < 24 * 60; m += 30) {
  slots.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
}
const forecastAlleys = alleys.map((a) => {
  const base = Math.round(90 + 60 * Math.exp(-a.distanceM / 500) + noise(10));
  const lift = 0.9 * Math.exp(-a.distanceM / 420);
  const end = toMin(upcoming.end);
  const series = slots.map((t) => {
    const tau = toMin(t) + 15 - end;
    const baseAt = Math.round(base * (toMin(t) < 22 * 60 ? 1 : 0.8 - 0.1 * ((toMin(t) - 22 * 60) / 30)));
    const up = tau < -60 ? 0.05 : lift * Math.exp(-((tau - 40) ** 2) / (2 * 35 ** 2)) + 0.05;
    const p50 = Math.round(baseAt * (1 + up));
    return { time: t, baseline: baseAt, p10: Math.round(p50 * 0.78), p50, p90: Math.round(p50 * 1.27) };
  });
  return { alleyId: a.id, series };
});

// 역 출구 혼잡 예보 (분산 안내 F8 최소 기능)
const stationForecast = stations.map((s) => {
  const end = toMin(upcoming.end);
  const peak = s.id === 'st-ddp' ? 2600 : s.id === 'st-dongdaemun' ? 1500 : 700;
  return {
    stationId: s.id,
    threshold: s.id === 'st-ddp' ? 1800 : 1600,
    series: times.map((t) => {
      const tau = toMin(t) - end;
      const v = 300 + (tau >= 0 ? peak * Math.exp(-((tau - 15) ** 2) / (2 * 14 ** 2)) : 0);
      return { time: t, exits: Math.round(v * (1 + noise(0.04))) };
    }),
  };
});

const meta = {
  kind: 'sample',
  generatedAt: '2026-11-29T00:00:00+09:00',
  note: '화면 개발용 예시 데이터입니다. 실제 측정값이 아니며 파이프라인 결과로 교체합니다.',
};

const write = (name, obj) => writeFileSync(join(OUT, name), JSON.stringify(obj, null, 1) + '\n');

write('site.json', {
  meta,
  site: { id: 'ddp', name: 'DDP·동대문', venue: VENUE, stations, alleys, cellSizeM: CELL },
  cells: cells.map(({ dx, dy, ...rest }) => rest),
  baseline,
  bands: BANDS.map((b) => ({ ...b, max: Number.isFinite(b.max) ? b.max : null })),
});
write('events.json', { meta, past: events, upcoming });
write('replays.json', { meta, replays });
write('forecast.json', {
  meta,
  eventId: upcoming.id,
  computedAt: '2026-12-05T18:00:00+09:00',
  assumptions: { usualClose: '22:00', conversion: 0.05 },
  alleys: forecastAlleys,
  stations: stationForecast,
});
write('backtest.json', {
  meta,
  metric: 'MAE (명/30분, 골목 통행 인원)',
  eventsEvaluated: 12,
  period: '2023-01 ~ 2026-10 (예시)',
  models: [
    { id: 'baseline', name: '기준 모델 (같은 요일·시간대 평균)', mae: 38.2, coverage80: null },
    { id: 'improved', name: '개선 모델 (행사·거리·시간 특성 + 부스팅)', mae: 24.7, coverage80: 0.81 },
  ],
});
write('collection.json', {
  meta,
  startedAt: '2026-11-29T10:00:00+09:00',
  lastAt: '2026-12-04T21:50:00+09:00',
  intervalMin: 10,
  places: 12,
  records: 9468,
  gaps: [{ from: '2026-12-01T03:10:00+09:00', to: '2026-12-01T03:40:00+09:00', reason: 'API 응답 지연' }],
});

console.log(`wrote sample data to ${OUT}: ${cells.length} cells, ${times.length} frames, ${events.length} events`);
