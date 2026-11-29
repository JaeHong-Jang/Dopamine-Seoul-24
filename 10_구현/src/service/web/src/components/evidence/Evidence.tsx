// 근거 표시 부품: 숫자 칩(누르면 출처), AI·자동 작성 표시, 실측/예측/가정 표시
import { useId, useState } from 'react';
import './evidence.css';

// 숫자 칩: 값 옆에 어디서 온 숫자인지 펼쳐 보인다
export function NumChip({ shown, label }: { shown: string; label: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span className="numchip-wrap">
      <button
        type="button"
        className="numchip"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((v) => !v)}
      >
        {shown}
      </button>
      {open && (
        <span id={id} role="note" className="numchip-pop">
          {label}
        </span>
      )}
    </span>
  );
}

// 자동으로 쓴 문장 표시. 규칙 모드면 "자동 작성 · 규칙", LLM이면 "AI 작성"
export function WrittenBy({ mode }: { mode: 'rules' | 'live' | 'replay' }) {
  return <span className="written-by">{mode === 'rules' ? '자동 작성 · 규칙' : mode === 'replay' ? 'AI 작성 · 녹화' : 'AI 작성'}</span>;
}

// 값의 성격: 실측 / 예측 / 가정 / 예시
export function KindTag({ kind }: { kind: 'measured' | 'forecast' | 'assumption' | 'sample' }) {
  const text = { measured: '실측', forecast: '예측', assumption: '가정', sample: '예시' }[kind];
  return <span className={`kind-tag kind-${kind}`}>{text}</span>;
}
