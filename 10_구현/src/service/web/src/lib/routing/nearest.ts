// 임의 좌표에서 그래프의 가장 가까운 노드를 찾는다 (소규모 그래프 대상 선형 탐색)
import type { LngLat, WalkGraph } from './types';

const M_PER_DEG_LAT = 111320;
const mPerDegLng = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180);

// 두 좌표 사이 평면 근사 거리(m). 짧은 거리에서만 쓴다
export function approxMeters(a: LngLat, b: LngLat): number {
  const dx = (a[0] - b[0]) * mPerDegLng((a[1] + b[1]) / 2);
  const dy = (a[1] - b[1]) * M_PER_DEG_LAT;
  return Math.hypot(dx, dy);
}

// 가장 가까운 노드 id와 그 거리(m). maxMeters보다 멀면 null
export function nearestNode(graph: WalkGraph, point: LngLat, maxMeters = 120): { id: string; distanceM: number } | null {
  let best: { id: string; distanceM: number } | null = null;
  for (const [id, coord] of Object.entries(graph.nodes)) {
    const d = approxMeters(point, coord);
    if (!best || d < best.distanceM) best = { id, distanceM: d };
  }
  if (!best || best.distanceM > maxMeters) return null;
  return best;
}
