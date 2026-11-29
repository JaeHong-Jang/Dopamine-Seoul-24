// 격자 중심 좌표 → 250m 정사각형 다각형, 경위도 ↔ 평면 미터 근사
import type { Cell, LngLat } from '../../data/types';

const M_PER_DEG_LAT = 111320;
const mPerDegLng = (lat: number) => 111320 * Math.cos((lat * Math.PI) / 180);

// 격자 하나의 다각형 (GeoJSON 좌표 고리)
export function cellRing(center: LngLat, sizeM: number): LngLat[] {
  const [lng, lat] = center;
  const dLat = sizeM / 2 / M_PER_DEG_LAT;
  const dLng = sizeM / 2 / mPerDegLng(lat);
  return [
    [lng - dLng, lat - dLat],
    [lng + dLng, lat - dLat],
    [lng + dLng, lat + dLat],
    [lng - dLng, lat + dLat],
    [lng - dLng, lat - dLat],
  ];
}

// 격자 전체의 경계 [서남, 동북]
export function cellsBounds(cells: Cell[], sizeM: number): [LngLat, LngLat] {
  const rings = cells.map((c) => cellRing(c.center, sizeM)).flat();
  const lngs = rings.map((p) => p[0]);
  const lats = rings.map((p) => p[1]);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}

// 기준점에서 미터 오프셋 (SVG 미니 지도용)
export function toMeters(origin: LngLat, p: LngLat): [number, number] {
  return [(p[0] - origin[0]) * mPerDegLng(origin[1]), (p[1] - origin[1]) * M_PER_DEG_LAT];
}
