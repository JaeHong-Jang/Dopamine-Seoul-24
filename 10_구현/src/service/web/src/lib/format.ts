// 숫자·날짜 표기와 증감 색 (문라이트 코랄·앰버 5단계 + 의미 중심 범례)
export const nf = new Intl.NumberFormat('ko-KR');

// +12% / -3% 형태
export const signedPct = (v: number) => `${v > 0 ? '+' : ''}${Math.round(v)}%`;

// 2026-12-05 → 12월 5일
export const md = (iso: string) => {
  const [, m, d] = iso.slice(0, 10).split('-').map(Number);
  return `${m}월 ${d}일`;
};

// ISO 시각 → 12월 5일 18:00
export const mdhm = (iso: string) => `${md(iso)} ${iso.slice(11, 16)}`;

// 도보 분 근사 (분속 75m 기준)
export const walkMin = (distanceM: number) => Math.max(1, Math.round(distanceM / 75));

// 증감(%)을 지도 색으로: 감소 슬레이트, 증가는 문라이트 앰버→코랄→골드 5단계
export function deltaColor(v: number) {
  if (v <= -8) return '#475569';
  if (v < 5) return '#1e293b';
  if (v < 15) return '#6b4c35';
  if (v < 35) return '#b05e28';
  if (v < 70) return '#e0722b';
  if (v < 130) return '#f5923e';
  return '#ffcb6b';
}

// 한눈에 의미가 통하는 지도 범례
export const deltaLegend = [
  { label: '평소', color: '#1e293b' },
  { label: '소폭 유입 (+15%)', color: '#b05e28' },
  { label: '골목 활발 (+35%)', color: '#e0722b' },
  { label: '인파 집중 (+70%)', color: '#f5923e' },
  { label: '혼잡 정점 (+130%)', color: '#ffcb6b' },
];
