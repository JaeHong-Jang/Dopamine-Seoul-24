// 라우팅 공개 API: 그래프 지연 로딩 + 보행 경로 찾기
import type { LngLat, RouteResult, SubwayGraph, WalkGraph } from './types';
import { shortestWalk } from './dijkstra';
import { approxMeters, nearestNode } from './nearest';

let walkGraphPromise: Promise<WalkGraph | null> | null = null;
let subwayGraphPromise: Promise<SubwayGraph | null> | null = null;

async function loadJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

// public/geo/*.json 에서 그래프를 한 번만 받아 캐시한다
export function getWalkGraph(): Promise<WalkGraph | null> {
  if (!walkGraphPromise) walkGraphPromise = loadJson<WalkGraph>('/geo/walk_graph.json');
  return walkGraphPromise;
}

export function getSubwayGraph(): Promise<SubwayGraph | null> {
  if (!subwayGraphPromise) subwayGraphPromise = loadJson<SubwayGraph>('/geo/subway_graph.json');
  return subwayGraphPromise;
}

// 임의 두 좌표 사이 보행 경로. 그래프 없음/노드 멀어서 라우팅 불가면 fallback (두 점 직선)
export async function walkRoute(from: LngLat, to: LngLat): Promise<RouteResult> {
  const graph = await getWalkGraph();
  if (!graph) return { coords: [from, to], lengthM: Math.round(approxMeters(from, to)), mode: 'fallback' };
  const a = nearestNode(graph, from);
  const b = nearestNode(graph, to);
  if (!a || !b) return { coords: [from, to], lengthM: Math.round(approxMeters(from, to)), mode: 'fallback' };
  const found = shortestWalk(graph, a.id, b.id);
  if (!found) return { coords: [from, to], lengthM: Math.round(approxMeters(from, to)), mode: 'fallback' };
  // 가장 가까운 노드가 출발·도착 지점과 멀리 있으면 양 끝에 "접근 보행" 선을 붙인다
  const coords: LngLat[] = [from, ...found.coords, to];
  const lengthM = Math.round(found.lengthM + a.distanceM + b.distanceM);
  return { coords, lengthM, mode: 'walk' };
}

// 여러 점을 순서대로 이어 건는다 (예: 행사장 → 골목 → 대안 역). 중복 좌표는 접점에서 합친다
export async function walkThrough(points: LngLat[]): Promise<RouteResult> {
  if (points.length < 2) return { coords: points, lengthM: 0, mode: 'fallback' };
  const legs: RouteResult[] = [];
  for (let i = 0; i < points.length - 1; i++) legs.push(await walkRoute(points[i], points[i + 1]));
  const coords: LngLat[] = [];
  let lengthM = 0;
  let mode: RouteResult['mode'] = 'walk';
  for (const leg of legs) {
    if (leg.mode !== 'walk') mode = 'fallback';
    lengthM += leg.lengthM;
    const start = coords.length ? 1 : 0; // 이전 구간 끝점과 다음 구간 시작점이 겹치므로 하나 건너뛴다
    for (let i = start; i < leg.coords.length; i++) coords.push(leg.coords[i]);
  }
  return { coords, lengthM: Math.round(lengthM), mode };
}

export type { WalkGraph, SubwayGraph, RouteResult, LngLat };
