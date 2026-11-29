// 코치에게 묻기 (F5): 답의 숫자는 엔진 값 칩, 답마다 숫자 검사 결과를 붙인다
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { NumChip, WrittenBy } from '../../components/evidence/Evidence';
import { currentMode } from '../../app/ModePill';
import { answer, exampleQuestions, type Answer } from './coach/rules';
import { checkAnswer } from './coach/guard';
import { resolveKey } from './coach/keys';

interface Turn {
  q: string;
  a: Answer;
}

const shown = (key: string) => resolveKey(key)?.shown ?? '??';

export function Coach({ alleyId }: { alleyId: string }) {
  // 처음 열면 대표 질문 하나에 답한 상태로 보여 준다 (골목이 바뀌면 부모가 key로 새로 만든다)
  const [turns, setTurns] = useState<Turn[]>(() => [{ q: exampleQuestions[0], a: answer(exampleQuestions[0], alleyId, shown) }]);
  const [text, setText] = useState('');
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' });
  }, [turns]);

  const ask = (q: string) => {
    if (!q.trim()) return;
    setTurns((t) => [...t, { q, a: answer(q, alleyId, shown) }]);
    setText('');
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    ask(text);
  };

  return (
    <div className="coach">
      <div className="coach-log" aria-live="polite">
        {turns.map((t, i) => {
          const g = checkAnswer(t.a, alleyId);
          return (
            <div key={i} className="turn">
              <p className="bubble q">{t.q}</p>
              <div className="bubble a">
                <p>
                  {t.a.parts.map((p, j) =>
                    p.t !== 'ref' ? (
                      <span key={j}>{p.v}</span>
                    ) : (
                      <NumChip key={j} shown={p.shown} label={resolveKey(p.key)?.label ?? p.key} />
                    ),
                  )}
                </p>
                <p className="a-meta">
                  <WrittenBy mode={currentMode} />
                  {(g.total > 0 || g.problems.length > 0) &&
                    (g.problems.length === 0 ? (
                      <span className="guard ok">숫자 검사 통과 {g.passed}/{g.total}</span>
                    ) : (
                      <span className="guard bad" title={g.problems.join('\n')}>
                        숫자 검사 실패 {g.problems.length}건
                      </span>
                    ))}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={end} />
      </div>

      <p className="coach-hint">밑줄 친 숫자를 누르면 어디서 계산된 숫자인지 볼 수 있어요.</p>

      <div className="coach-chips" role="group" aria-label="예시 질문">
        {exampleQuestions.map((q) => (
          <button key={q} type="button" onClick={() => ask(q)}>
            {q}
          </button>
        ))}
      </div>
      <form className="coach-input" onSubmit={onSubmit}>
        <label className="visually-hidden" htmlFor="coach-q">
          코치에게 질문
        </label>
        <input id="coach-q" value={text} onChange={(e) => setText(e.target.value)} placeholder="궁금한 걸 물어보세요" />
        <button type="submit" className="btn btn-primary" disabled={!text.trim()}>
          묻기
        </button>
      </form>
    </div>
  );
}
