// 지도 배경(Basemap) 관리: OpenFreeMap 무료 벡터 다크/라이트(API 키 불필요) + 한국 국토교통부 VWorld(야간·일반·위성) + 오프라인 벡터
export type BasemapId = 'openfreemap-dark' | 'openfreemap-light' | 'vworld-midnight' | 'vworld-base' | 'vworld-satellite' | 'offline-vector';

const STORAGE_KEY = 'night_alley_vworld_key';

export interface BasemapOption {
  id: BasemapId;
  label: string;
  needsVworldKey: boolean;
  dark: boolean;
  attribution: string;
}

export const BASEMAP_OPTIONS: BasemapOption[] = [
  {
    id: 'openfreemap-dark',
    label: '실제 다크 지도',
    needsVworldKey: false,
    dark: true,
    attribution: 'OpenFreeMap · OpenStreetMap',
  },
  {
    id: 'openfreemap-light',
    label: '실제 밝은 지도',
    needsVworldKey: false,
    dark: false,
    attribution: 'OpenFreeMap · OpenStreetMap',
  },
  {
    id: 'vworld-midnight',
    label: '브이월드 야간',
    needsVworldKey: true,
    dark: true,
    attribution: '국토교통부 VWorld',
  },
  {
    id: 'vworld-base',
    label: '브이월드 일반',
    needsVworldKey: true,
    dark: false,
    attribution: '국토교통부 VWorld',
  },
  {
    id: 'vworld-satellite',
    label: '브이월드 위성',
    needsVworldKey: true,
    dark: true,
    attribution: '국토교통부 VWorld',
  },
  {
    id: 'offline-vector',
    label: '오프라인 벡터',
    needsVworldKey: false,
    dark: true,
    attribution: '동대문 로컬 벡터',
  },
];

// .env(VITE_VWORLD_API_KEY) 또는 브라우저 저장소에서 VWorld API 키를 읽는다
export function getVworldKey(): string {
  const envKey = (import.meta.env.VITE_VWORLD_API_KEY as string | undefined)?.trim() ?? '';
  if (envKey) return envKey;
  try {
    return window.localStorage.getItem(STORAGE_KEY)?.trim() ?? '';
  } catch {
    return '';
  }
}

// 브라우저에서 바로 VWorld API 키를 저장할 수 있게 지원
export function saveVworldKey(key: string) {
  try {
    const clean = key.trim();
    if (clean) window.localStorage.setItem(STORAGE_KEY, clean);
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 저장소 접근 불가 환경 무시
  }
}

// URL ?offline=1 여부 (오프라인 시연·자동 캡처용)
export function isOfflineMapForced(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('offline') === '1';
}

// 초기 기본 배경 선택: VWorld 키가 있으면 브이월드 야간, 오프라인 강제면 벡터, 아니면 API 키 없는 무료 OpenFreeMap 다크 지도
export function defaultBasemap(): BasemapId {
  if (isOfflineMapForced()) return 'offline-vector';
  if (getVworldKey()) return 'vworld-midnight';
  return 'openfreemap-dark';
}

// 배경별 MapLibre style 정의 반환 (원격 벡터 스타일 URL | 래스터 타일 스타일 | 오프라인 배경)
export function resolveBasemapSpec(
  id: BasemapId,
  vworldKey: string,
): { kind: 'style-url'; url: string } | { kind: 'raster'; tiles: string[]; dark: boolean } | { kind: 'offline' } {
  if (id === 'offline-vector') return { kind: 'offline' };
  if (id === 'openfreemap-dark') {
    return { kind: 'style-url', url: 'https://tiles.openfreemap.org/styles/dark' };
  }
  if (id === 'openfreemap-light') {
    return { kind: 'style-url', url: 'https://tiles.openfreemap.org/styles/positron' };
  }
  const key = vworldKey.trim();
  if (!key) return { kind: 'offline' };
  if (id === 'vworld-midnight') {
    return { kind: 'raster', tiles: [`https://api.vworld.kr/req/wmts/1.0.0/${key}/midnight/{z}/{y}/{x}.png`], dark: true };
  }
  if (id === 'vworld-base') {
    return { kind: 'raster', tiles: [`https://api.vworld.kr/req/wmts/1.0.0/${key}/Base/{z}/{y}/{x}.png`], dark: false };
  }
  if (id === 'vworld-satellite') {
    return { kind: 'raster', tiles: [`https://api.vworld.kr/req/wmts/1.0.0/${key}/Satellite/{z}/{y}/{x}.jpeg`], dark: true };
  }
  return { kind: 'offline' };
}
