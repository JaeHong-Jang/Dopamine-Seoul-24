// 보행 그래프와 지하철 그래프의 형식. 전처리 스크립트가 같은 형식으로 쓴다
export type LngLat = [number, number];

// 보행 그래프: 좌표 반올림을 노드 id로 쓴다
export interface WalkGraph {
  nodes: Record<string, LngLat>;
  // [a, b, 길이m, 간선 geometry(여러 점)]
  edges: [string, string, number, LngLat[]][];
  meta?: Record<string, unknown>;
}

// 지하철 그래프: 역↔역 간선 geometry를 호선별로
export interface SubwayStation {
  id: string;
  name: string;
  lngLat: LngLat;
  lines: string[];
}

export interface SubwayLine {
  ref: string;
  color: string;
}

export interface SubwayGraph {
  stations: SubwayStation[];
  lines: SubwayLine[];
  // [stationA, stationB, 호선 ref, geometry, 길이m]
  edges: [string, string, string, LngLat[], number][];
  meta?: Record<string, unknown>;
}

// 라우팅 결과: 좌표열 + 총 길이(m) + 설명
export interface RouteResult {
  coords: LngLat[];
  lengthM: number;
  // 그래프가 없거나 노드가 멀어 라우팅을 못 하면 'fallback'
  mode: 'walk' | 'fallback';
}
