// 화면이 읽는 데이터의 형식. 파이프라인은 이 형식대로 src/data/json/*.json을 쓴다.

export type LngLat = [number, number];

// 모든 파일 머리: 예시(sample)인지 실측(measured)인지
export interface Meta {
  kind: 'sample' | 'measured';
  generatedAt: string;
  note: string;
}

export interface Place {
  id: string;
  name: string;
  lngLat: LngLat;
  cellId: string;
}

export interface Alley extends Place {
  distanceM: number;
}

export interface Cell {
  id: string;
  center: LngLat;
  distanceM: number;
}

export interface Band {
  id: string;
  label: string;
  min: number;
  max: number | null;
}

export interface SiteFile {
  meta: Meta;
  site: {
    id: string;
    name: string;
    venue: { name: string; lngLat: LngLat };
    stations: Place[];
    alleys: Alley[];
    cellSizeM: number;
  };
  cells: Cell[];
  baseline: Record<string, number>;
  bands: Band[];
}

export interface EventInfo {
  id: string;
  name: string;
  date: string;
  weekday: string;
  start: string;
  end: string;
}

export interface EventsFile {
  meta: Meta;
  past: EventInfo[];
  upcoming: EventInfo;
}

// 격자별 평소 대비 증감(%) 시계열. times와 같은 길이
export interface Replay {
  eventId: string;
  times: string[];
  deltaPct: Record<string, number[]>;
}

export interface ReplaysFile {
  meta: Meta;
  replays: Record<string, Replay>;
}

export interface Slot {
  time: string;
  baseline: number;
  p10: number;
  p50: number;
  p90: number;
}

export interface ForecastFile {
  meta: Meta;
  eventId: string;
  computedAt: string;
  assumptions: { usualClose: string; conversion: number };
  alleys: { alleyId: string; series: Slot[] }[];
  stations: { stationId: string; threshold: number; series: { time: string; exits: number }[] }[];
}

export interface BacktestFile {
  meta: Meta;
  metric: string;
  eventsEvaluated: number;
  period: string;
  models: { id: string; name: string; mae: number; coverage80: number | null }[];
}

export interface CollectionFile {
  meta: Meta;
  startedAt: string;
  lastAt: string;
  intervalMin: number;
  places: number;
  records: number;
  gaps: { from: string; to: string; reason: string }[];
}
