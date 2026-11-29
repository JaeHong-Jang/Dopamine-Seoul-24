// 답변에 들어가는 숫자는 모두 "키"로 엔진 출력을 가리킨다. 키를 실제 값과 표기로 푼다.
import { alleyById, eventById, eventsFile, forecastFile, replaysFile, usualLabel } from '../../../data';
import { outlookFor, vsBaselinePct } from '../../../lib/actions';
import { alleyPeak } from '../../../lib/analysis';
import { nf, signedPct } from '../../../lib/format';

export type Resolved = { value: number | string; shown: string; label: string };

// 키가 가리키는 골목 (골목과 무관한 키면 null)
export function alleyOfKey(key: string): string | null {
  const [kind, ...rest] = key.split(':');
  if (kind === 'f' || kind === 'o') return rest[0];
  if (kind === 'r') return rest[1];
  return null;
}

// 숫자 값이면 유한한 수인지 확인한다 (NaN·Infinity는 풀 수 없는 값으로 본다)
const ok = (r: Resolved): Resolved | null => (typeof r.value === 'number' && !Number.isFinite(r.value) ? null : r);

// 키 형식
// f:<골목>:<HH>:<MM>:<p10|p50|p90|baseline>  예보 30분 값
// o:<골목>:<항목>                            권장 행동 계산값
// a:conversion | a:usualClose                가정
// e:upcoming:end                             다가오는 행사 종료 시각
// r:<행사>:<골목>:peak|peakTime              지난 행사 골목 최대 증감
export function resolveKey(key: string): Resolved | null {
  const [kind, ...rest] = key.split(':');
  if (kind === 'f') {
    const [alleyId, time, field] = [rest[0], `${rest[1]}:${rest[2]}`, rest[3]];
    const slot = forecastFile.alleys.find((a) => a.alleyId === alleyId)?.series.find((s) => s.time === time);
    if (!slot || !['p10', 'p50', 'p90', 'baseline'].includes(field)) return null;
    const v = slot[field as 'p10' | 'p50' | 'p90' | 'baseline'];
    return ok({ value: v, shown: `${nf.format(v)}명`, label: `예측 엔진 · ${time} 30분 ${field}` });
  }
  if (kind === 'o') {
    const [alleyId, field] = rest;
    const alley = alleyById(alleyId);
    const o = alley ? outlookFor(forecastFile, alleyId) : null;
    if (!alley || !o) return null;
    const label = `예측 엔진 · ${alley.name}`;
    const people = (v: number, what: string) => ok({ value: v, shown: `${nf.format(v)}명`, label: `${label} · ${what}` });
    const time = (v: string | null, what: string) => (v ? { value: v, shown: v, label: `${label} · ${what}` } : null);
    switch (field) {
      case 'riseFrom':
        return time(o.riseFrom, '평소보다 15% 이상 늘기 시작');
      case 'extendUntil':
        return time(o.extendUntil, '연장 권장 시각');
      case 'extendMin':
        return o.extendMin > 0 ? { value: o.extendMin, shown: `${o.extendMin}분`, label: `${label} · 평소 마감 뒤 연장 시간` } : null;
      case 'extraCustomers':
        return people(o.extraCustomers, '연장 시간 예상 손님 (전환율 가정)');
      case 'extraPassers':
        return people(o.extraPassers, '연장 시간 통행 p50 합');
      case 'peakTime':
        return time(o.peak.time, '가장 많은 30분 시작');
      case 'peakEnd':
        return time(o.peakEnd, '가장 많은 30분 끝');
      case 'peakP50':
        return people(o.peak.p50, '가장 많은 30분 p50');
      case 'totalP50':
        return people(o.totalP50, '예보 구간 p50 합');
      case 'totalBaseline':
        return people(o.totalBaseline, `${usualLabel} 합`);
      case 'vsBaselinePct': {
        const pct = vsBaselinePct(o);
        return pct === null ? null : { value: pct, shown: signedPct(pct), label: `${label} · ${usualLabel} 대비` };
      }
      default:
        return null;
    }
  }
  if (kind === 'a' && rest[0] === 'conversion') {
    const v = forecastFile.assumptions.conversion;
    return ok({ value: v, shown: `${Math.round(v * 100)}%`, label: '가정 · 지나가는 사람 중 들어오는 비율' });
  }
  if (kind === 'a' && rest[0] === 'usualClose') {
    const v = forecastFile.assumptions.usualClose;
    return { value: v, shown: v, label: '가정 · 평소 마감 시각' };
  }
  if (kind === 'e' && rest[0] === 'upcoming' && rest[1] === 'end') {
    const v = eventsFile.upcoming.end;
    return { value: v, shown: v, label: `행사 일정 · ${eventsFile.upcoming.name} 종료` };
  }
  if (kind === 'r') {
    const [eventId, alleyId, field] = rest;
    const ev = eventById(eventId);
    const alley = alleyById(alleyId);
    const replay = replaysFile.replays[eventId];
    if (!ev || !alley || !replay) return null;
    const p = alleyPeak(replay, alley.cellId, ev);
    if (!p) return null;
    if (field === 'peak') return ok({ value: p.value, shown: signedPct(p.value), label: `생활인구 다시 보기 · ${ev.name} · 평소 대비 최대` });
    if (field === 'peakTime') return { value: p.time, shown: p.time, label: `생활인구 다시 보기 · ${ev.name} · 최대 시각` };
    return null;
  }
  return null;
}
