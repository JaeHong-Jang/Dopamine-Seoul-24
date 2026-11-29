// 행사 1건의 리포트 지표 (F6): 확산 반경, 머문 시간, 골목별 최대 증감, 거리 띠 시계열
import { eventById, replaysFile, site, siteFile } from '../../data';
import { alleyPeak, bandSeries, dwellMinutes, peakSpillIndex, spreadRadius } from '../../lib/analysis';
import { signedPct } from '../../lib/format';

export type EventMetrics = NonNullable<ReturnType<typeof eventMetrics>>;

// 리포트 대상이 없으면 null
export function eventMetrics(eventId: string) {
  const event = eventById(eventId);
  const replay = replaysFile.replays[eventId];
  if (!event || !replay) return null;
  const { cells, bands } = siteFile;
  const series = bandSeries(replay, cells, bands).sort((a, b) => a.band.min - b.band.min);
  const peakIdx = peakSpillIndex(replay, cells, bands, event); // 측정 구간이 없으면 null
  const alleys = site.alleys
    .map((a) => {
      const p = alleyPeak(replay, a.cellId, event);
      return { id: a.id, name: a.name, distanceM: a.distanceM, value: p?.value ?? null, time: p?.time ?? null, shown: p ? signedPct(p.value) : '—' };
    })
    .sort((a, b) => a.distanceM - b.distanceM);
  return {
    event,
    replay,
    series,
    peakIdx,
    peakTime: peakIdx === null ? null : replay.times[peakIdx],
    radius: spreadRadius(replay, cells, bands, event),
    dwell: dwellMinutes(replay, cells, bands, event),
    alleys,
    topAlley: alleys.find((a) => a.value !== null) ?? null,
  };
}

// 머문 시간 표기: 끝까지 안 떨어졌으면 "N분 이상"
export const dwellText = (d: EventMetrics['dwell']) => (d === null ? '—' : d.censored ? `${d.min}분 이상` : `${d.min}분`);
