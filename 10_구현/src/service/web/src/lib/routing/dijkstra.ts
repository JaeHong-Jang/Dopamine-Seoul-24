// 보행 그래프 Dijkstra. 결과는 간선을 이은 좌표열과 총 길이(m)
import type { LngLat, WalkGraph } from './types';
import { MinHeap } from './heap';

// 인접 목록 캐시: 그래프가 바뀔 때마다 새로 만들지 않고 WeakMap에 저장
interface AdjEntry {
  to: string;
  len: number;
  coords: LngLat[];
  reversed: boolean; // 원본 간선과 반대 방향이면 좌표를 뒤집어 쓴다
}

const ADJ_CACHE = new WeakMap<WalkGraph, Map<string, AdjEntry[]>>();

export function adjacency(graph: WalkGraph): Map<string, AdjEntry[]> {
  const cached = ADJ_CACHE.get(graph);
  if (cached) return cached;
  const adj = new Map<string, AdjEntry[]>();
  for (const [a, b, len, coords] of graph.edges) {
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push({ to: b, len, coords, reversed: false });
    adj.get(b)!.push({ to: a, len, coords, reversed: true });
  }
  ADJ_CACHE.set(graph, adj);
  return adj;
}

export interface DijkstraResult {
  // 간선을 이은 좌표열 (중복 꼭짓점 제거)
  coords: LngLat[];
  lengthM: number;
}

// startId → endId 최단 보행 경로. 못 찾으면 null
export function shortestWalk(graph: WalkGraph, startId: string, endId: string): DijkstraResult | null {
  if (startId === endId) return { coords: [graph.nodes[startId]], lengthM: 0 };
  const adj = adjacency(graph);
  if (!adj.has(startId) || !adj.has(endId)) return null;

  const dist = new Map<string, number>();
  // 각 노드까지 경로의 마지막 간선: [이전 노드, coords, reversed]
  const prev = new Map<string, { from: string; coords: LngLat[]; reversed: boolean }>();
  dist.set(startId, 0);
  const heap = new MinHeap();
  heap.push(0, startId);

  while (heap.size > 0) {
    const popped = heap.pop();
    if (!popped) break;
    const [d, u] = popped;
    if (u === endId) break;
    // 이미 더 짧은 경로가 있으면 건너뛴다 (중복 push 처리)
    if (d > (dist.get(u) ?? Infinity)) continue;
    for (const e of adj.get(u) ?? []) {
      const nd = d + e.len;
      if (nd < (dist.get(e.to) ?? Infinity)) {
        dist.set(e.to, nd);
        prev.set(e.to, { from: u, coords: e.coords, reversed: e.reversed });
        heap.push(nd, e.to);
      }
    }
  }

  if (!prev.has(endId)) return null;

  // endId에서 거꾸로 따라 올라가며 간선 좌표를 수집
  const chunks: LngLat[][] = [];
  let cur = endId;
  while (cur !== startId) {
    const p = prev.get(cur);
    if (!p) return null;
    const coords = p.reversed ? [...p.coords].reverse() : p.coords;
    chunks.unshift(coords);
    cur = p.from;
  }

  // 간선을 이어 붙인다 (이음새 꼭짓점은 한 번만)
  const out: LngLat[] = [];
  for (const c of chunks) {
    if (out.length) out.pop();
    out.push(...c);
  }
  return { coords: out, lengthM: Math.round(dist.get(endId)!) };
}
