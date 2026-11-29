// 데이터 파일을 한 곳에서 읽어 형식을 붙인다. 화면은 이 모듈만 통해 데이터를 본다.
import siteJson from './json/site.json';
import eventsJson from './json/events.json';
import replaysJson from './json/replays.json';
import forecastJson from './json/forecast.json';
import backtestJson from './json/backtest.json';
import collectionJson from './json/collection.json';
import type {
  BacktestFile,
  CollectionFile,
  EventsFile,
  ForecastFile,
  ReplaysFile,
  SiteFile,
} from './types';

export const siteFile = siteJson as unknown as SiteFile;
export const eventsFile = eventsJson as unknown as EventsFile;
export const replaysFile = replaysJson as unknown as ReplaysFile;
export const forecastFile = forecastJson as unknown as ForecastFile;
export const backtestFile = backtestJson as unknown as BacktestFile;
export const collectionFile = collectionJson as unknown as CollectionFile;

// 하나라도 예시 데이터면 화면 전체에 예시 표시를 띄운다
export const isSample = [siteFile, eventsFile, replaysFile, forecastFile, backtestFile, collectionFile].some(
  (f) => f.meta.kind === 'sample',
);

export const site = siteFile.site;

// 가장 최근 지난 행사 (날짜 기준). 없으면 undefined
export const latestPast = [...eventsFile.past].sort((a, b) => b.date.localeCompare(a.date))[0];

// 백테스트: 기준 모델 대비 오차 변화(%). 음수면 줄었다(좋아짐). 모델이 없거나 기준 오차가 0이면 null
export function backtestChange() {
  const base = backtestFile.models.find((x) => x.id === 'baseline');
  const imp = backtestFile.models.find((x) => x.id === 'improved');
  if (!base || !imp || base.mae <= 0) return null;
  return Math.round(((imp.mae - base.mae) / base.mae) * 100);
}

// 비교 기준 이름: 다가오는 행사와 같은 요일의 평소 값
export const usualLabel = `평소 ${eventsFile.upcoming.weekday}요일`;

// id로 골목·역·행사 찾기
export const alleyById = (id: string) => site.alleys.find((a) => a.id === id);
export const stationById = (id: string) => site.stations.find((s) => s.id === id);
export const eventById = (id: string) =>
  eventsFile.past.find((e) => e.id === id) ?? (eventsFile.upcoming.id === id ? eventsFile.upcoming : undefined);

// 서비스가 쓰는 열린데이터 목록 (출처 띠·데이터 화면 공용). 공공누리 유형은 원문 확인 전
export const datasets = [
  { id: 'OA-23016', name: '서울 생활인구 (250m 격자)', unit: '250m 격자 · 1시간', use: '행사 전후 골목 인원 변화', license: '확인 전' },
  { id: 'OA-21285', name: '서울시 실시간 도시데이터', unit: '주요 장소 · 약 10분', use: '당일 보정, 상시 수집', license: '확인 전' },
  { id: 'OA-15486', name: '서울시 문화행사 정보', unit: '행사 1건', use: '행사 일정·종료 시각', license: '확인 전' },
  { id: 'OA-15572', name: '상권분석서비스 추정매출', unit: '상권 · 분기 · 시간대', use: '야간 매출 비중', license: '확인 전' },
  { id: 'OA-12252', name: '지하철 호선별 역별 승하차 인원', unit: '역 · 1시간', use: '역 혼잡 예보', license: '확인 전' },
  { id: 'OA-15560', name: '상권분석서비스 상권영역', unit: '상권 경계', use: '골목 범위', license: '확인 전' },
] as const;
