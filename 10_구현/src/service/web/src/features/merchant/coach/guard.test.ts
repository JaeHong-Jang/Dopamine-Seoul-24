// 코치 답변 숫자 검사 테스트: 모든 골목 × 예시 질문이 통과하고, 고친 숫자·다른 골목 숫자는 잡아낸다
import { describe, expect, it } from 'vitest';
import { site } from '../../../data';
import { answer, exampleQuestions, intentOf, type Answer } from './rules';
import { checkAnswer } from './guard';
import { resolveKey } from './keys';

const shown = (key: string) => resolveKey(key)?.shown ?? '??';

describe('상인 코치 숫자 검사', () => {
  it('예시 질문 5개 × 모든 골목이 검사를 통과하고 "??"가 없다', () => {
    for (const alley of site.alleys) {
      for (const q of exampleQuestions) {
        const a = answer(q, alley.id, shown);
        expect(checkAnswer(a, alley.id).problems, `${alley.name} / ${q}`).toEqual([]);
        expect(a.parts.some((p) => p.t === 'ref' && p.shown === '??'), `${alley.name} / ${q}`).toBe(false);
      }
    }
  });

  it('질문 의도를 고른다', () => {
    expect(intentOf('몇 시까지 열까요?')).toBe('close');
    expect(intentOf('비 오면요?')).toBe('weather');
    expect(intentOf('지난 행사 때는요?')).toBe('past');
    expect(intentOf('언제 제일 붐벼요?')).toBe('peak');
    expect(intentOf('평소보다 많아요?')).toBe('compare');
    expect(intentOf('지난주랑 비교하면 많아요?')).toBe('compare');
  });

  it('엔진과 다른 숫자를 넣으면 잡아낸다', () => {
    const id = site.alleys[0].id;
    const a = answer('언제 제일 붐벼요?', id, shown);
    const tampered: Answer = {
      ...a,
      parts: a.parts.map((p) => (p.t === 'ref' && p.key.endsWith('peakP50') ? { ...p, shown: '999명' } : p)),
    };
    expect(checkAnswer(tampered, id).problems.some((m) => m.startsWith('값 불일치'))).toBe(true);
  });

  it('문장에 출처 없는 숫자가 있으면 잡아낸다', () => {
    const a: Answer = { intent: 'peak', parts: [{ t: 'text', v: '손님 40명이 와요' }] };
    expect(checkAnswer(a, site.alleys[0].id).problems[0]).toMatch('출처 없는 숫자');
  });

  it('골목 이름 속 숫자(예: 을지로4가)는 실패로 보지 않는다', () => {
    const a: Answer = { intent: 'compare', parts: [{ t: 'name', v: '을지로4가 골목' }, { t: 'text', v: ' 앞이에요.' }] };
    expect(checkAnswer(a, site.alleys[0].id).problems).toEqual([]);
  });

  it('다른 골목의 숫자를 인용하면 잡아낸다', () => {
    const [a1, a2] = site.alleys;
    const key = `o:${a2.id}:peakP50`;
    const a: Answer = { intent: 'peak', parts: [{ t: 'ref', key, shown: shown(key) }] };
    expect(checkAnswer(a, a1.id).problems[0]).toMatch('다른 골목 숫자');
  });

  it('예보가 없는 골목은 오류 없이 "예보 없음"으로 답한다', () => {
    const a = answer('몇 시까지 열까요?', 'no-such-alley', shown);
    expect(a.intent).toBe('nodata');
    expect(resolveKey('o:no-such-alley:peakP50')).toBeNull();
  });
});
