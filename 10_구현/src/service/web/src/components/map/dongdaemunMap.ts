// 동대문·DDP 실좌표 기반 오프라인 야간 지도 벡터 층 (청계천, 간선도로, 지하철 노선, 공원, DDP 실루엣, 거리 원)
import type { Feature, FeatureCollection, LineString, Polygon } from 'geojson';
import type { Alley, LngLat } from '../../data/types';

export interface RoadSegment {
  id: string;
  name?: string;
  kind: 'arterial' | 'secondary' | 'alley';
  coords: LngLat[];
}

export interface SubwayLine {
  id: string;
  name: string;
  color: string;
  coords: LngLat[];
}

export interface LandmarkArea {
  id: string;
  name: string;
  kind: 'ddp' | 'park';
  coords: LngLat[];
}

// 청계천 (서→동)
export const CHEONGGYECHEON: LngLat[] = [
  [126.9942, 37.5691],
  [126.9988, 37.5692],
  [127.0038, 37.5693],
  [127.0094, 37.5695],
  [127.0145, 37.5701],
  [127.0192, 37.5708],
  [127.0244, 37.5716],
];

// 주요 간선·보조 도로 (실제 동대문·DDP 도로망)
export const ROADS: RoadSegment[] = [
  // 종로 · 왕산로
  {
    id: 'jongno',
    name: '종로',
    kind: 'arterial',
    coords: [
      [126.9942, 37.5708],
      [127.0012, 37.5709],
      [127.0098, 37.5714],
      [127.0163, 37.5732],
      [127.0244, 37.5754],
    ],
  },
  // 청계천로 (남측/북측 대표 축)
  {
    id: 'cheonggyecheon-ro',
    name: '청계천로',
    kind: 'secondary',
    coords: [
      [126.9942, 37.5688],
      [127.0038, 37.5690],
      [127.0095, 37.5692],
      [127.0188, 37.5704],
      [127.0244, 37.5713],
    ],
  },
  // 을지로
  {
    id: 'euljiro',
    name: '을지로',
    kind: 'arterial',
    coords: [
      [126.9942, 37.5669],
      [126.9998, 37.5668],
      [127.0056, 37.5663],
      [127.0092, 37.5661],
      [127.0135, 37.5658],
      [127.0177, 37.5656],
      [127.0244, 37.5649],
    ],
  },
  // 퇴계로
  {
    id: 'toegyero',
    name: '퇴계로',
    kind: 'arterial',
    coords: [
      [126.9942, 37.5626],
      [127.0015, 37.5635],
      [127.0065, 37.5643],
      [127.0115, 37.5650],
      [127.0177, 37.5656],
      [127.0244, 37.5662],
    ],
  },
  // 장충단로 (남북 핵심 축)
  {
    id: 'jangchungdan-ro',
    name: '장충단로',
    kind: 'arterial',
    coords: [
      [127.0062, 37.5784],
      [127.0086, 37.5746],
      [127.0098, 37.5714],
      [127.0090, 37.5682],
      [127.0080, 37.5651],
      [127.0069, 37.5616],
      [127.0053, 37.5582],
      [127.0038, 37.5546],
    ],
  },
  // 다산로 (동측 남북 축)
  {
    id: 'dasan-ro',
    name: '다산로',
    kind: 'arterial',
    coords: [
      [127.0166, 37.5784],
      [127.0163, 37.5732],
      [127.0172, 37.5692],
      [127.0177, 37.5656],
      [127.0156, 37.5618],
      [127.0135, 37.5586],
      [127.0108, 37.5546],
    ],
  },
  // 동호로 (서남 축)
  {
    id: 'dongho-ro',
    name: '동호로',
    kind: 'secondary',
    coords: [
      [127.0012, 37.5709],
      [127.0014, 37.5668],
      [127.0022, 37.5625],
      [127.0046, 37.5588],
      [127.0088, 37.5546],
    ],
  },
  // 창경궁로 (서측)
  {
    id: 'changgyeonggung-ro',
    kind: 'secondary',
    coords: [
      [126.9980, 37.5784],
      [126.9982, 37.5709],
      [126.9980, 37.5669],
      [126.9978, 37.5629],
      [126.9974, 37.5546],
    ],
  },
  // 마장로 (DDP 북측 동쪽)
  {
    id: 'majang-ro',
    kind: 'secondary',
    coords: [
      [127.0092, 37.5682],
      [127.0144, 37.5683],
      [127.0195, 37.5686],
      [127.0244, 37.5689],
    ],
  },
  // 난계로 (동쪽 남북)
  {
    id: 'nangye-ro',
    kind: 'secondary',
    coords: [
      [127.0216, 37.5784],
      [127.0215, 37.5712],
      [127.0214, 37.5653],
      [127.0210, 37.5546],
    ],
  },
  // 지봉로 · 창신길 (창신동 골목 연결)
  {
    id: 'changsin-gil',
    kind: 'secondary',
    coords: [
      [127.0098, 37.5714],
      [127.0123, 37.5733],
      [127.0138, 37.5762],
      [127.0148, 37.5784],
    ],
  },
  // 청구로 · 신당 떡볶이 골목 축
  {
    id: 'sindang-gil',
    kind: 'alley',
    coords: [
      [127.0115, 37.5650],
      [127.0144, 37.5644],
      [127.0163, 37.5639],
      [127.0177, 37.5656],
    ],
  },
  // 광희동 중앙아시아 거리 · 골목 축
  {
    id: 'gwanghui-gil',
    kind: 'alley',
    coords: [
      [127.0036, 37.5654],
      [127.0058, 37.5650],
      [127.0079, 37.5651],
    ],
  },
  // 장충동 족발골목 축
  {
    id: 'jangchung-gil',
    kind: 'alley',
    coords: [
      [127.0055, 37.5604],
      [127.0081, 37.5597],
      [127.0114, 37.5602],
      [127.0156, 37.5618],
    ],
  },
  // 율곡로 (북측)
  {
    id: 'yulgok-ro',
    kind: 'secondary',
    coords: [
      [126.9942, 37.5754],
      [127.0018, 37.5758],
      [127.0078, 37.5752],
      [127.0098, 37.5714],
    ],
  },
];

// 서울 지하철 노선 (야간 지도용 채도 절제 색상)
export const SUBWAY_LINES: SubwayLine[] = [
  {
    id: 'line-1',
    name: '1호선',
    color: '#3b6fd8',
    coords: [
      [126.9942, 37.5708],
      [127.0098, 37.5714],
      [127.0163, 37.5732],
      [127.0244, 37.5754],
    ],
  },
  {
    id: 'line-2',
    name: '2호선',
    color: '#3aa856',
    coords: [
      [126.9942, 37.5669],
      [127.0022, 37.5666],
      [127.0079, 37.5651],
      [127.0132, 37.5655],
      [127.0177, 37.5656],
      [127.0244, 37.5648],
    ],
  },
  {
    id: 'line-4',
    name: '4호선',
    color: '#37a4d8',
    coords: [
      [127.0055, 37.5784],
      [127.0098, 37.5714],
      [127.0079, 37.5651],
      [127.0038, 37.5608],
      [126.9968, 37.5612],
    ],
  },
  {
    id: 'line-6',
    name: '6호선',
    color: '#b8743b',
    coords: [
      [127.0108, 37.5546],
      [127.0138, 37.5602],
      [127.0177, 37.5656],
      [127.0163, 37.5732],
      [127.0178, 37.5784],
    ],
  },
];

// 역 노선 배지
export const STATION_LINES: Record<string, { num: string; color: string }[]> = {
  'st-ddp': [
    { num: '2', color: '#3aa856' },
    { num: '4', color: '#37a4d8' },
    { num: '5', color: '#8b5cc6' },
  ],
  'st-dongdaemun': [
    { num: '1', color: '#3b6fd8' },
    { num: '4', color: '#37a4d8' },
  ],
  'st-sindang': [
    { num: '2', color: '#3aa856' },
    { num: '6', color: '#b8743b' },
  ],
};

// DDP 곡선 건축물 실루엣 및 인근 공원
export const LANDMARKS: LandmarkArea[] = [
  {
    id: 'ddp-building',
    name: 'DDP',
    kind: 'ddp',
    coords: [
      [127.0078, 37.5673],
      [127.0094, 37.5678],
      [127.0110, 37.5672],
      [127.0112, 37.5662],
      [127.0100, 37.5657],
      [127.0085, 37.5660],
      [127.0076, 37.5667],
      [127.0078, 37.5673],
    ],
  },
  {
    id: 'park-hullyeonwon',
    name: '훈련원공원',
    kind: 'park',
    coords: [
      [127.0018, 37.5674],
      [127.0046, 37.5674],
      [127.0046, 37.5664],
      [127.0018, 37.5664],
      [127.0018, 37.5674],
    ],
  },
  {
    id: 'park-jangchung',
    name: '장충단공원',
    kind: 'park',
    coords: [
      [127.0012, 37.5600],
      [127.0054, 37.5600],
      [127.0058, 37.5568],
      [127.0016, 37.5566],
      [127.0012, 37.5600],
    ],
  },
  {
    id: 'park-naksan',
    name: '낙산공원',
    kind: 'park',
    coords: [
      [127.0068, 37.5778],
      [127.0106, 37.5776],
      [127.0102, 37.5748],
      [127.0066, 37.5752],
      [127.0068, 37.5778],
    ],
  },
];

// 행사장 기준 거리 원 (GeoJSON LineString)
const M_PER_DEG_LAT = 111320;
const mPerDegLng = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180);

export function circleCoords(center: LngLat, radiusM: number, steps = 72): LngLat[] {
  const [lng, lat] = center;
  const dLng = mPerDegLng(lat);
  const pts: LngLat[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    pts.push([lng + (Math.cos(a) * radiusM) / dLng, lat + (Math.sin(a) * radiusM) / M_PER_DEG_LAT]);
  }
  return pts;
}

export function ringsGeoJSON(center: LngLat, radii = [250, 500, 750, 1000]): FeatureCollection<LineString> {
  return {
    type: 'FeatureCollection',
    features: radii.map((r) => ({
      type: 'Feature',
      properties: { radiusM: r, label: r >= 1000 ? '1km' : `${r}m` },
      geometry: { type: 'LineString', coordinates: circleCoords(center, r) },
    })),
  };
}

export function roadsGeoJSON(): FeatureCollection<LineString> {
  return {
    type: 'FeatureCollection',
    features: ROADS.map((r) => ({
      type: 'Feature',
      properties: { id: r.id, kind: r.kind, name: r.name ?? '' },
      geometry: { type: 'LineString', coordinates: r.coords },
    })),
  };
}

export function streamGeoJSON(): FeatureCollection<LineString> {
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { name: '청계천' },
        geometry: { type: 'LineString', coordinates: CHEONGGYECHEON },
      },
    ],
  };
}

export function subwayGeoJSON(): FeatureCollection<LineString> {
  return {
    type: 'FeatureCollection',
    features: SUBWAY_LINES.map((l) => ({
      type: 'Feature',
      properties: { id: l.id, name: l.name, color: l.color },
      geometry: { type: 'LineString', coordinates: l.coords },
    })),
  };
}

export function landmarksGeoJSON(): FeatureCollection<Polygon> {
  return {
    type: 'FeatureCollection',
    features: LANDMARKS.map((lm) => ({
      type: 'Feature',
      properties: { id: lm.id, name: lm.name, kind: lm.kind },
      geometry: { type: 'Polygon', coordinates: [lm.coords] },
    })),
  };
}

// 행사장 → 각 골목 보행 동선 (가벼운 곡선)
export function alleyPathsGeoJSON(venue: LngLat, alleys: Alley[]): FeatureCollection<LineString> {
  const features: Feature<LineString>[] = alleys.map((a) => {
    const mid: LngLat = [(venue[0] + a.lngLat[0]) / 2, (venue[1] + a.lngLat[1]) / 2];
    return {
      type: 'Feature',
      properties: { id: a.id, name: a.name, distanceM: a.distanceM },
      geometry: { type: 'LineString', coordinates: [venue, mid, a.lngLat] },
    };
  });
  return { type: 'FeatureCollection', features };
}

// 분산 우회 경로 (행사장 → 골목 → 대안 역)
export function detourRouteCoords(venue: LngLat, alley: LngLat, altStation: LngLat): LngLat[] {
  return [venue, alley, altStation];
}
