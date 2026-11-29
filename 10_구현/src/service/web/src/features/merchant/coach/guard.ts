// 숫자 검사: 답변의 숫자가 모두 엔진 출력에서 왔는지 확인한다 (F5 완료 기준)
import type { Answer } from './rules';
import { alleyOfKey, resolveKey } from './keys';

export interface GuardResult {
  passed: number;
  total: number;
  problems: string[];
}

// alleyId: 질문한 골목. 다른 골목 숫자를 인용하면 실패로 본다
export function checkAnswer(a: Answer, alleyId: string): GuardResult {
  const problems: string[] = [];
  let passed = 0;
  let total = 0;
  for (const p of a.parts) {
    if (p.t === 'name') continue; // 고유명사 안의 숫자(예: 을지로4가)는 검사하지 않는다
    if (p.t === 'text') {
      // 문장 부분에 숫자가 있으면 출처 없는 숫자다
      if (/\d/.test(p.v)) problems.push(`출처 없는 숫자: "${p.v.trim()}"`);
      continue;
    }
    total += 1;
    const owner = alleyOfKey(p.key);
    const r = resolveKey(p.key);
    if (owner !== null && owner !== alleyId) {
      problems.push(`다른 골목 숫자: ${p.key}`);
    } else if (!r) {
      problems.push(`풀 수 없는 키: ${p.key}`);
    } else if (r.shown !== p.shown) {
      problems.push(`값 불일치: ${p.key} 엔진 ${r.shown} / 답변 ${p.shown}`);
    } else {
      passed += 1;
    }
  }
  return { passed, total, problems };
}
