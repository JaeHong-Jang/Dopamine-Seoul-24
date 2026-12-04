// 통합 대시보드 야간 지도: 부드러운 가로등 불빛 열지도(기본) + 원본 250m 격자(선택) + OpenFreeMap/VWorld 배경
import { useEffect, useMemo, useRef, useState } from 'react';
import { Map as MLMap, Marker, NavigationControl, setWorkerUrl, type GeoJSONSource, type StyleSpecification } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import type { FeatureCollection, LineString, Point, Polygon } from 'geojson';
import type { Alley, Cell, LngLat, Place } from '../../data/types';
import { deltaColor, nf, signedPct, walkMin } from '../../lib/format';
import { BASEMAP_OPTIONS, resolveBasemapSpec, type BasemapId } from './basemaps';
import {
  STATION_LINES,
  landmarksGeoJSON,
  ringsGeoJSON,
  roadsGeoJSON,
  streamGeoJSON,
  subwayGeoJSON,
} from './dongdaemunMap';
import { cellRing, cellsBounds } from './geo';
import { getSubwayGraph, walkRoute, walkThrough } from '../../lib/routing';
import type { SubwayGraph } from '../../lib/routing';
import 'maplibre-gl/dist/maplibre-gl.css';
import './map.css';

setWorkerUrl(workerUrl);

interface DetourOverlay {
  alley: Alley;
  congestedStation: Place;
  altStation: Place;
}

interface Props {
  cells: Cell[];
  cellSizeM: number;
  values: Record<string, number>; // 250m 격자별 평소 대비 증감(%)
  venue: { name: string; lngLat: LngLat };
  stations: Place[];
  alleys: Alley[];
  basemap?: BasemapId;
  vworldKey?: string;
  detour?: DetourOverlay | null;
  highlightStations?: string[];
  selectedAlley?: string | null;
  highlightBand?: { min: number; max: number | null } | null;
  displayMode?: 'heat' | 'grid'; // 기본 'heat': 부드러운 가로등 열지도, 'grid': 원본 250m 통계 격자
  showRings?: boolean;
  showSubway?: boolean;
  showDetour?: boolean;
  onSelectAlley?: (id: string | null) => void;
  padding?: { top: number; right: number; bottom: number; left: number };
}

interface HoverInfo {
  id: string;
  v: number;
  distanceM: number;
  alleyName: string | null;
  x: number;
  y: number;
}

// 부드러운 가로등 불빛 열지도용 포인트 GeoJSON (원본 250m 격자 중심점 + 증감 가중치)
function heatPointsGeoJSON(
  cells: Cell[],
  values: Record<string, number>,
  highlightBand?: { min: number; max: number | null } | null,
): FeatureCollection<Point> {
  return {
    type: 'FeatureCollection',
    features: cells.map((c) => {
      const v = values[c.id] ?? 0;
      const inBand = !highlightBand || (c.distanceM >= highlightBand.min && (highlightBand.max === null || c.distanceM < highlightBand.max));
      const rawWeight = Math.max(0, Math.min(1, v / 155));
      return {
        type: 'Feature',
        properties: {
          weight: inBand ? rawWeight : rawWeight * 0.12,
        },
        geometry: { type: 'Point', coordinates: c.center },
      };
    }),
  };
}

// 원본 250m 격자 폴리곤 (호버 히트박스 겸 원본 격자 보기 모드용)
function cellsGeoJSON(
  cells: Cell[],
  size: number,
  values: Record<string, number>,
  visibleGrid: boolean,
  hasRealMap: boolean,
  highlightBand?: { min: number; max: number | null } | null,
): FeatureCollection<Polygon> {
  return {
    type: 'FeatureCollection',
    features: cells.map((c) => {
      const v = values[c.id] ?? 0;
      const inBand = !highlightBand || (c.distanceM >= highlightBand.min && (highlightBand.max === null || c.distanceM < highlightBand.max));
      let op = 0.001; // 열지도 모드에서도 호버 툴팁이 동작하도록 투명 히트 영역 유지
      if (visibleGrid) {
        const scale = hasRealMap ? 0.62 : 0.85;
        if (v <= -8) op = 0.45 * scale;
        else if (v < 5) op = 0.02;
        else if (v < 15) op = 0.32 * scale;
        else if (v < 35) op = 0.5 * scale;
        else if (v < 70) op = 0.66 * scale;
        else if (v < 130) op = 0.78 * scale;
        else op = 0.86 * scale;
        if (!inBand) op *= 0.2;
      }
      return {
        type: 'Feature',
        id: c.id,
        properties: {
          id: c.id,
          color: deltaColor(v),
          opacity: op,
          v,
          distanceM: c.distanceM,
        },
        geometry: { type: 'Polygon', coordinates: [cellRing(c.center, size)] },
      };
    }),
  };
}

// 경로 좌표열 캐시: 혼잡 역 선과 우회 선을 라우팅 결과(또는 직선)로 그린다
interface RoutedDetour {
  congested: LngLat[];
  alt: LngLat[];
  routed: boolean; // 두 구간 모두 Dijkstra로 해결했는지
}

function detourGeoJSON(venue: LngLat, detour: DetourOverlay | null, routed: RoutedDetour | null): FeatureCollection<LineString> {
  if (!detour) return { type: 'FeatureCollection', features: [] };
  // 라우팅 결과가 아직 없으면 두 점 직선을 임시로 보여 준다 (바뀌면 다시 그려짐)
  const congested = routed?.congested ?? [venue, detour.congestedStation.lngLat];
  const alt = routed?.alt ?? [venue, detour.alley.lngLat, detour.altStation.lngLat];
  return {
    type: 'FeatureCollection',
    features: [
      { type: 'Feature', properties: { kind: 'congested' }, geometry: { type: 'LineString', coordinates: congested } },
      { type: 'Feature', properties: { kind: 'alt' }, geometry: { type: 'LineString', coordinates: alt } },
    ],
  };
}

// 실제 지하철 노선 GeoJSON (OSM 기반). 그래프가 없으면 null
function realSubwayGeoJSON(graph: SubwayGraph): FeatureCollection<LineString> {
  const colorOf = Object.fromEntries(graph.lines.map((l) => [l.ref, l.color]));
  return {
    type: 'FeatureCollection',
    features: graph.edges.map(([a, b, ref, coords], i) => ({
      type: 'Feature',
      properties: { id: `sub-${i}`, name: `${ref}호선`, color: colorOf[ref] ?? '#8e968f', ref, from: a, to: b },
      geometry: { type: 'LineString', coordinates: coords },
    })),
  };
}

// 역 이름표
function stationEl(s: Place) {
  const el = document.createElement('div');
  el.className = 'map-label map-label-station';
  const lines = STATION_LINES[s.id] ?? [];
  const dots = lines.map((l) => `<span class="line-dot" style="background:${l.color}">${l.num}</span>`).join('');
  el.innerHTML = `${dots}<span>${s.name}</span>`;
  return el;
}

// 골목 이름표 (클릭 가능 + 현재 증감 수치)
function alleyEl(a: Alley) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'map-label map-label-alley';
  el.innerHTML = `<span class="alley-name">${a.name}</span><span class="alley-val num"></span>`;
  return el;
}

// 행사장 이름표
function venueEl(name: string) {
  const el = document.createElement('div');
  el.className = 'map-label map-label-venue';
  el.innerHTML = `<span class="venue-dot"></span><span>${name}</span>`;
  return el;
}

const STATION_POS: Record<string, { anchor: 'top' | 'bottom' | 'left' | 'right'; offset: [number, number] }> = {
  'st-ddp': { anchor: 'top', offset: [18, 12] },
  'st-dongdaemun': { anchor: 'right', offset: [-10, 0] },
  'st-sindang': { anchor: 'left', offset: [10, 0] },
};

const ALLEY_POS: Record<string, { anchor: 'top' | 'bottom' | 'left' | 'right'; offset: [number, number] }> = {
  'al-gwanghui': { anchor: 'right', offset: [-8, 0] },
  'al-sindang': { anchor: 'top', offset: [0, 8] },
  'al-jangchung': { anchor: 'top', offset: [0, 8] },
  'al-changsin': { anchor: 'left', offset: [8, -4] },
};

export function GridMap(props: Props) {
  const {
    cells,
    cellSizeM,
    values,
    venue,
    stations,
    alleys,
    basemap = 'openfreemap-dark',
    vworldKey = '',
    detour = null,
    highlightStations = [],
    selectedAlley,
    highlightBand = null,
    displayMode = 'heat',
    showRings = true,
    showSubway = false,
    showDetour = false,
    onSelectAlley,
    padding,
  } = props;

  const box = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const stationEls = useRef<Record<string, HTMLElement>>({});
  const alleyEls = useRef<Record<string, HTMLElement>>({});
  const onSelect = useRef(onSelectAlley);
  onSelect.current = onSelectAlley;
  const [hover, setHover] = useState<HoverInfo | null>(null);
  // Dijkstra로 푼 우회 경로 좌표열. 라우팅이 끝나면 지도의 detour 레이어가 이걸로 다시 그려진다
  const [routedDetour, setRoutedDetour] = useState<RoutedDetour | null>(null);
  // OSM 기반 실제 지하철 노선 geometry (한 번 로드, 로드 전에는 기본 하드코딩 사용)
  const [realSubway, setRealSubway] = useState<SubwayGraph | null>(null);

  const spec = useMemo(() => resolveBasemapSpec(basemap, vworldKey), [basemap, vworldKey]);
  const hasRealMap = spec.kind !== 'offline';
  const basemapMeta = BASEMAP_OPTIONS.find((b) => b.id === basemap);

  const latest = useRef({ values, highlightBand, hasRealMap, detour, displayMode });
  latest.current = { values, highlightBand, hasRealMap, detour, displayMode };

  const alleyByCell = useMemo(() => Object.fromEntries(alleys.map((a) => [a.cellId, a])), [alleys]);
  const alleyByCellRef = useRef(alleyByCell);
  alleyByCellRef.current = alleyByCell;

  useEffect(() => {
    if (!box.current) return;

    let styleArg: string | StyleSpecification;
    if (spec.kind === 'style-url') {
      styleArg = spec.url;
    } else if (spec.kind === 'raster') {
      styleArg = {
        version: 8,
        sources: {
          basemap: { type: 'raster', tiles: spec.tiles, tileSize: 256, maxzoom: 19 },
        },
        layers: [
          { id: 'bg', type: 'background', paint: { 'background-color': spec.dark ? '#121716' : '#efeee8' } },
          { id: 'basemap-raster', type: 'raster', source: 'basemap', paint: { 'raster-opacity': 0.96, 'raster-fade-duration': 150 } },
        ],
      };
    } else {
      styleArg = {
        version: 8,
        sources: {},
        layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#121716' } }],
      };
    }

    const m = new MLMap({
      container: box.current,
      style: styleArg,
      bounds: cellsBounds(cells, cellSizeM),
      fitBoundsOptions: { padding: padding ?? { top: 44, right: 44, bottom: 152, left: 44 } },
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      localIdeographFontFamily: "'Pretendard Variable', 'Pretendard', 'Malgun Gothic', 'Apple SD Gothic Neo', sans-serif",
      maxZoom: 17.5,
      minZoom: 12.5,
    });
    m.touchZoomRotate.disableRotation();
    m.addControl(new NavigationControl({ showCompass: false }), 'top-right');

    m.on('load', () => {
      // OpenFreeMap 무료 벡터 지도의 라벨을 한국어(name:ko -> name)로 자동 전환 (VWorld 키 없이도 한국어 지도 표시)
      if (spec.kind === 'style-url') {
        for (const layer of m.getStyle().layers ?? []) {
          if (layer.type !== 'symbol') continue;
          const tf = m.getLayoutProperty(layer.id, 'text-field');
          if (tf) {
            try {
              m.setLayoutProperty(layer.id, 'text-field', ['coalesce', ['get', 'name:ko'], ['get', 'name']]);
            } catch {
              // 일부 번호판·아이콘 레이어 무시
            }
          }
        }
      }
      const firstSymbol = spec.kind === 'style-url' ? m.getStyle().layers?.find((l) => l.type === 'symbol')?.id : undefined;

      // 오프라인 전용 밤 숲·도로·청계천 벡터
      m.addSource('landmarks', { type: 'geojson', data: landmarksGeoJSON() });
      if (spec.kind === 'offline') {
        m.addLayer({
          id: 'parks-fill',
          type: 'fill',
          source: 'landmarks',
          filter: ['==', ['get', 'kind'], 'park'],
          paint: { 'fill-color': '#192b22', 'fill-opacity': 0.92 },
        });
        m.addSource('stream', { type: 'geojson', data: streamGeoJSON() });
        m.addLayer({
          id: 'stream-glow',
          type: 'line',
          source: 'stream',
          paint: { 'line-color': '#1d3840', 'line-width': 10, 'line-opacity': 0.85 },
          layout: { 'line-cap': 'round', 'line-join': 'round' },
        });
        m.addLayer({
          id: 'stream-core',
          type: 'line',
          source: 'stream',
          paint: { 'line-color': '#35606e', 'line-width': 3.5, 'line-opacity': 0.9 },
          layout: { 'line-cap': 'round', 'line-join': 'round' },
        });
        m.addSource('roads', { type: 'geojson', data: roadsGeoJSON() });
        m.addLayer({
          id: 'roads-secondary',
          type: 'line',
          source: 'roads',
          filter: ['!=', ['get', 'kind'], 'arterial'],
          paint: { 'line-color': '#202a27', 'line-width': 2.5 },
          layout: { 'line-cap': 'round', 'line-join': 'round' },
        });
        m.addLayer({
          id: 'roads-arterial',
          type: 'line',
          source: 'roads',
          filter: ['==', ['get', 'kind'], 'arterial'],
          paint: { 'line-color': '#2d3a36', 'line-width': 5 },
          layout: { 'line-cap': 'round', 'line-join': 'round' },
        });
      }

      // 1. 부드러운 가로등 불빛 열지도 (250m 격자 중심점 기반 연속 확산 표현)
      m.addSource('heat', {
        type: 'geojson',
        data: heatPointsGeoJSON(cells, latest.current.values, latest.current.highlightBand),
      });
      m.addLayer(
        {
          id: 'heat-glow',
          type: 'heatmap',
          source: 'heat',
          paint: {
            'heatmap-weight': ['get', 'weight'],
            'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 12, 0.95, 15, 1.5],
            'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 12, 34, 14, 58, 16, 92],
            'heatmap-opacity': 0.86,
            'heatmap-color': [
              'interpolate',
              ['linear'],
              ['heatmap-density'],
              0,
              'rgba(31, 75, 56, 0)',
              0.18,
              'rgba(148, 116, 54, 0.36)',
              0.42,
              'rgba(204, 150, 56, 0.62)',
              0.7,
              'rgba(233, 185, 84, 0.82)',
              1,
              'rgba(255, 240, 184, 0.95)',
            ],
          },
          layout: { visibility: latest.current.displayMode === 'heat' ? 'visible' : 'none' },
        },
        firstSymbol,
      );

      // 2. 250m 격자 (원본 격자 보기 모드 + 열지도 모드에서는 투명 호버 히트박스)
      m.addSource('cells', {
        type: 'geojson',
        data: cellsGeoJSON(
          cells,
          cellSizeM,
          latest.current.values,
          latest.current.displayMode === 'grid',
          latest.current.hasRealMap,
          latest.current.highlightBand,
        ),
      });
      m.addLayer(
        {
          id: 'cells-fill',
          type: 'fill',
          source: 'cells',
          paint: {
            'fill-color': ['get', 'color'],
            'fill-opacity': ['get', 'opacity'],
          },
        },
        firstSymbol,
      );
      m.addLayer(
        {
          id: 'cells-line',
          type: 'line',
          source: 'cells',
          paint: {
            'line-color': basemapMeta?.dark === false ? '#78716c' : '#3a4a44',
            'line-width': 0.8,
            'line-opacity': 0.35,
          },
          layout: { visibility: latest.current.displayMode === 'grid' ? 'visible' : 'none' },
        },
        firstSymbol,
      );

      // 3. 지하철 노선 (설정에서 켤 때만)
      m.addSource('subway', { type: 'geojson', data: subwayGeoJSON() });
      m.addLayer(
        {
          id: 'subway-line',
          type: 'line',
          source: 'subway',
          paint: {
            'line-color': ['get', 'color'],
            'line-width': 2.2,
            'line-opacity': 0.55,
            'line-dasharray': [3, 2],
          },
          layout: { visibility: showSubway ? 'visible' : 'none' },
        },
        firstSymbol,
      );

      // 4. 거리 동심원 (250m, 500m, 750m, 1km)
      m.addSource('rings', { type: 'geojson', data: ringsGeoJSON(venue.lngLat) });
      m.addLayer({
        id: 'rings-line',
        type: 'line',
        source: 'rings',
        paint: {
          'line-color': basemapMeta?.dark === false ? '#545b54' : '#a7b0a9',
          'line-width': 1.1,
          'line-opacity': 0.36,
          'line-dasharray': [4, 4],
        },
        layout: { visibility: showRings ? 'visible' : 'none' },
      });

      // 5. 분산 우회 동선
      m.addSource('detour', { type: 'geojson', data: detourGeoJSON(venue.lngLat, latest.current.detour, null) });
      m.addLayer({
        id: 'detour-hot',
        type: 'line',
        source: 'detour',
        filter: ['==', ['get', 'kind'], 'congested'],
        paint: { 'line-color': '#dc4c4c', 'line-width': 3.8, 'line-dasharray': [2, 2] },
        layout: { visibility: showDetour ? 'visible' : 'none' },
      });
      m.addLayer({
        id: 'detour-alt',
        type: 'line',
        source: 'detour',
        filter: ['==', ['get', 'kind'], 'alt'],
        paint: { 'line-color': '#7ee0b4', 'line-width': 5, 'line-opacity': 0.95 },
        layout: { 'line-cap': 'round', 'line-join': 'round', visibility: showDetour ? 'visible' : 'none' },
      });

      // 6. DDP 건축물 실루엣
      m.addLayer({
        id: 'ddp-fill',
        type: 'fill',
        source: 'landmarks',
        filter: ['==', ['get', 'kind'], 'ddp'],
        paint: { 'fill-color': '#fff0b8', 'fill-opacity': 0.2 },
      });
      m.addLayer({
        id: 'ddp-line',
        type: 'line',
        source: 'landmarks',
        filter: ['==', ['get', 'kind'], 'ddp'],
        paint: { 'line-color': basemapMeta?.dark === false ? '#1f4b38' : '#fff0b8', 'line-width': 2 },
      });

      // 격자 호버 툴팁
      m.on('mousemove', 'cells-fill', (e) => {
        const f = e.features?.[0];
        if (!f || !f.properties) return;
        const id = String(f.properties.id);
        const v = Number(f.properties.v);
        const distanceM = Number(f.properties.distanceM);
        const alley = alleyByCellRef.current[id];
        m.getCanvas().style.cursor = 'pointer';
        setHover({
          id,
          v,
          distanceM,
          alleyName: alley?.name ?? null,
          x: e.point.x,
          y: e.point.y,
        });
      });

      m.on('mouseleave', 'cells-fill', () => {
        m.getCanvas().style.cursor = '';
        setHover(null);
      });

      m.on('click', 'cells-fill', (e) => {
        const f = e.features?.[0];
        if (!f || !f.properties) return;
        const alley = alleyByCellRef.current[String(f.properties.id)];
        if (alley) onSelect.current?.(alley.id);
      });
    });

    // 마커 등록
    new Marker({ element: venueEl(venue.name), anchor: 'bottom', offset: [0, -10] }).setLngLat(venue.lngLat).addTo(m);
    stations.forEach((s) => {
      const el = stationEl(s);
      stationEls.current[s.id] = el;
      const pos = STATION_POS[s.id] ?? { anchor: 'bottom', offset: [0, -4] };
      new Marker({ element: el, anchor: pos.anchor, offset: pos.offset }).setLngLat(s.lngLat).addTo(m);
    });
    alleys.forEach((a) => {
      const el = alleyEl(a);
      const valEl = el.querySelector('.alley-val');
      if (valEl) valEl.textContent = signedPct(latest.current.values[a.cellId] ?? 0);
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onSelect.current?.(a.id);
      });
      alleyEls.current[a.id] = el;
      const pos = ALLEY_POS[a.id] ?? { anchor: 'top', offset: [0, 6] };
      new Marker({ element: el, anchor: pos.anchor, offset: pos.offset }).setLngLat(a.lngLat).addTo(m);
    });

    map.current = m;
    const ro = new ResizeObserver(() => {
      m.resize();
      m.fitBounds(cellsBounds(cells, cellSizeM), {
        padding: padding ?? { top: 44, right: 44, bottom: 152, left: 44 },
        duration: 0,
      });
    });
    ro.observe(box.current);
    return () => {
      ro.disconnect();
      m.remove();
      map.current = null;
    };
  }, [basemap, vworldKey]);

  // 시각·강조 띠·표시 모드 변경 시 열지도와 격자 데이터 동시 갱신
  useEffect(() => {
    const m = map.current;
    const heatSrc = m?.getSource('heat') as GeoJSONSource | undefined;
    heatSrc?.setData(heatPointsGeoJSON(cells, values, highlightBand));
    const cellSrc = m?.getSource('cells') as GeoJSONSource | undefined;
    cellSrc?.setData(cellsGeoJSON(cells, cellSizeM, values, displayMode === 'grid', hasRealMap, highlightBand));
    alleys.forEach((a) => {
      const el = alleyEls.current[a.id];
      const valEl = el?.querySelector('.alley-val');
      if (valEl) valEl.textContent = signedPct(values[a.cellId] ?? 0);
    });
  }, [cells, cellSizeM, values, hasRealMap, highlightBand, displayMode, alleys]);

  useEffect(() => {
    const m = map.current;
    const src = m?.getSource('detour') as GeoJSONSource | undefined;
    src?.setData(detourGeoJSON(venue.lngLat, detour, routedDetour));
  }, [venue.lngLat, detour, routedDetour]);

  // detour가 바뀌면 Dijkstra로 보행 경로를 다시 푼다. async라서 바뀔 때마다 알리버트(invalidate)
  useEffect(() => {
    if (!detour) {
      setRoutedDetour(null);
      return;
    }
    let alive = true;
    (async () => {
      const [cong, alt] = await Promise.all([
        walkRoute(venue.lngLat, detour.congestedStation.lngLat),
        walkThrough([venue.lngLat, detour.alley.lngLat, detour.altStation.lngLat]),
      ]);
      if (!alive) return;
      setRoutedDetour({
        congested: cong.coords,
        alt: alt.coords,
        routed: cong.mode === 'walk' && alt.mode === 'walk',
      });
    })();
    return () => {
      alive = false;
    };
  }, [venue.lngLat, detour]);

  // 지하철 그래프를 한 번 로드. 로드되면 'subway' 소스를 실제 geometry로 교체한다
  useEffect(() => {
    let alive = true;
    getSubwayGraph().then((g) => {
      if (alive && g) setRealSubway(g);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    const m = map.current;
    const src = m?.getSource('subway') as GeoJSONSource | undefined;
    if (!src) return;
    src.setData(realSubway ? realSubwayGeoJSON(realSubway) : subwayGeoJSON());
  }, [realSubway]);

  // 보조 레이어 표시 토글
  useEffect(() => {
    const m = map.current;
    if (!m || !m.isStyleLoaded()) return;
    const vis = (b: boolean) => (b ? 'visible' : 'none');
    if (m.getLayer('heat-glow')) m.setLayoutProperty('heat-glow', 'visibility', vis(displayMode === 'heat'));
    if (m.getLayer('cells-line')) m.setLayoutProperty('cells-line', 'visibility', vis(displayMode === 'grid'));
    if (m.getLayer('rings-line')) m.setLayoutProperty('rings-line', 'visibility', vis(showRings));
    if (m.getLayer('subway-line')) m.setLayoutProperty('subway-line', 'visibility', vis(showSubway));
    if (m.getLayer('detour-hot')) m.setLayoutProperty('detour-hot', 'visibility', vis(showDetour));
    if (m.getLayer('detour-alt')) m.setLayoutProperty('detour-alt', 'visibility', vis(showDetour));
  }, [displayMode, showRings, showSubway, showDetour]);

  useEffect(() => {
    Object.entries(stationEls.current).forEach(([id, el]) => el.classList.toggle('hot', highlightStations.includes(id)));
    Object.entries(alleyEls.current).forEach(([id, el]) => el.classList.toggle('selected', id === selectedAlley));
  }, [highlightStations, selectedAlley]);

  return (
    <div className="gridmap" aria-label="동대문·DDP 야간 확산 지도: 평소 같은 요일·시간대 대비 증감" role="img">
      <div ref={box} className="gridmap-canvas" />
      <span className="map-attrib">{basemapMeta?.attribution ?? '서울 야간 지도'}</span>
      {hover && (
        <div
          className="map-tooltip"
          style={{
            left: Math.min(Math.max(hover.x + 14, 14), (box.current?.clientWidth ?? 600) - 244),
            top: Math.min(Math.max(hover.y - 84, 72), (box.current?.clientHeight ?? 560) - 210),
          }}
          role="status"
        >
          <p className="mt-head">
            <span>{hover.alleyName ?? `250m 집계구 ${hover.id}`}</span>
            <strong className={`num ${hover.v >= 15 ? 'mt-up' : ''}`}>{signedPct(hover.v)}</strong>
          </p>
          <p className="mt-sub">
            DDP에서 {nf.format(hover.distanceM)}m (도보 약 {walkMin(hover.distanceM)}분)
          </p>
          <p className="mt-sub">
            {hover.v >= 70
              ? '행사 인파가 강하게 집중된 구간'
              : hover.v >= 20
                ? '행사 종료 인파가 유입 중인 골목권'
                : '평소 같은 요일과 비슷한 조용한 구간'}
          </p>
        </div>
      )}
    </div>
  );
}
