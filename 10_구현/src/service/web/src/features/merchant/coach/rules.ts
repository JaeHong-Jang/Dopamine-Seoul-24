// 규칙 모드 상인 코치: 질문 의도를 골라 엔진 값(키)만 넣은 답을 만든다.
// LLM 모드도 같은 Part 형식으로 답해야 하고, 숫자는 키로만 넣는다.
import { alleyById, forecastFile, latestPast, usualLabel } from '../../../data';
import { outlookFor } from '../../../lib/actions';

// text: 문장(숫자 금지) / name: 고유명사(숫자 허용, 예: 을지로4가) / ref: 엔진 값
export type Part = { t: 'text'; v: string } | { t: 'name'; v: string } | { t: 'ref'; key: string; shown: string };

export interface Answer {
  intent: 'close' | 'compare' | 'peak' | 'weather' | 'past' | 'unknown' | 'nodata';
  parts: Part[];
}

export const exampleQuestions = ['몇 시까지 열까요?', '평소보다 많아요?', '언제 제일 붐벼요?', '지난 행사 때는요?', '비 오면요?'];

// 템플릿의 {키}는 ref로, [[이름]]은 name으로 바꾼다. 표기는 검사기가 다시 확인한다.
function compose(template: string, names: Record<string, string>, resolve: (key: string) => string): Part[] {
  const parts: Part[] = [];
  const re = /\{([^}]+)\}|\[\[([^\]]+)\]\]/g;
  let last = 0;
  for (const m of template.matchAll(re)) {
    if (m.index! > last) parts.push({ t: 'text', v: template.slice(last, m.index) });
    if (m[1]) parts.push({ t: 'ref', key: m[1], shown: resolve(m[1]) });
    else parts.push({ t: 'name', v: names[m[2]] ?? m[2] });
    last = m.index! + m[0].length;
  }
  if (last < template.length) parts.push({ t: 'text', v: template.slice(last) });
  return parts;
}

// 질문 → 의도
export function intentOf(q: string): Exclude<Answer['intent'], 'nodata'> {
  if (/비 ?(오|와|내)|날씨|눈 ?(오|와)|추우|추워|우산/.test(q)) return 'weather';
  if (/지난 ?행사|저번 ?행사|지난번|예전|전에/.test(q)) return 'past';
  if (/몇 ?시까지|연장|마감|닫|문 ?열/.test(q)) return 'close';
  if (/언제|제일|가장|붐|몰려|피크/.test(q)) return 'peak';
  if (/평소|많아|적어|비교|얼마나/.test(q)) return 'compare';
  return 'unknown';
}

// 질문에 답한다. resolveShown은 키 → 화면 표기 (엔진 출력에서 가져옴)
export function answer(q: string, alleyId: string, resolveShown: (key: string) => string): Answer {
  const intent = intentOf(q);
  const o = outlookFor(forecastFile, alleyId);
  const names = { alley: alleyById(alleyId)?.name ?? '이 골목', usual: usualLabel };
  if (!o && intent !== 'weather' && intent !== 'past') {
    return { intent: 'nodata', parts: compose('[[alley]]은 아직 오늘 예보가 없어요.', names, resolveShown) };
  }
  const k = (field: string) => `o:${alleyId}:${field}`;
  let tpl: string;
  switch (intent) {
    case 'close':
      tpl = o!.extendUntil
        ? `평소처럼 {a:usualClose}에 닫으면 행사 손님을 놓쳐요. {${k('extendUntil')}}까지 열면 그동안 {${k('extraPassers')}}이 지나갈 것으로 보여요. 그중 {a:conversion}가 들어온다고 치면 손님 {${k('extraCustomers')}} 정도예요.`
        : `오늘은 {a:usualClose} 이후에 평소보다 크게 늘지 않아요. 평소대로 닫으셔도 돼요.`;
      break;
    case 'compare':
      tpl = `오늘 저녁부터 자정까지 [[alley]] 앞을 지나는 사람은 {${k('totalP50')}}으로 예상돼요. [[usual]] {${k('totalBaseline')}}보다 {${k('vsBaselinePct')}}예요.`;
      break;
    case 'peak':
      tpl = `{${k('peakTime')}}부터 {${k('peakEnd')}}까지가 가장 많아요. 이 사이에 {${k('peakP50')}} 안팎이 지나갈 것으로 보여요. 행사는 {e:upcoming:end}에 끝나요.`;
      break;
    case 'past':
      tpl = latestPast
        ? `지난 행사 때 [[alley]]은 평소보다 최대 {r:${latestPast.id}:${alleyId}:peak}까지 늘었어요. 가장 많았던 때는 {r:${latestPast.id}:${alleyId}:peakTime}이에요.`
        : '아직 비교할 지난 행사가 없어요.';
      break;
    case 'weather':
      tpl = '날씨는 아직 예측에 넣지 않았어요. 비가 오면 숫자가 달라질 수 있으니, 오늘 예보는 맑은 날 기준으로 봐 주세요.';
      break;
    default:
      tpl = '그 질문은 아직 답하지 못해요. "몇 시까지 열까요?"나 "언제 제일 붐벼요?"처럼 물어봐 주세요.';
  }
  return { intent, parts: compose(tpl, names, resolveShown) };
}
