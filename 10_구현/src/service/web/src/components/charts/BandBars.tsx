// 거리별 감소: 거리 띠마다 평소 대비 증감(%)을 가로 막대로 (선택·호버 강조 지원)
import { signedPct } from '../../lib/format';
import './charts.css';

interface Props {
  rows: { label: string; value: number }[];
  max?: number;
  dark?: boolean;
  activeIndex?: number | null;
  onHoverIndex?: (idx: number | null) => void;
}

export function BandBars({ rows, max, dark = false, activeIndex = null, onHoverIndex }: Props) {
  const m = max ?? Math.max(20, ...rows.map((r) => Math.abs(r.value)));
  return (
    <div className={`bandbars ${dark ? 'dark' : ''}`} role="table" aria-label="거리별 평소 대비 증감">
      {rows.map((r, i) => (
        <div
          className={`bb-row ${onHoverIndex ? 'interactive' : ''} ${activeIndex === i ? 'active' : ''}`}
          role="row"
          key={r.label}
          onMouseEnter={() => onHoverIndex?.(i)}
          onMouseLeave={() => onHoverIndex?.(null)}
          onClick={() => onHoverIndex?.(activeIndex === i ? null : i)}
        >
          <span className="bb-label" role="rowheader">
            {r.label}
          </span>
          <span className="bb-track" role="cell">
            <span
              className={`bb-fill ${r.value < 0 ? 'neg' : ''}`}
              style={{ width: `${Math.min(100, (Math.abs(r.value) / m) * 100)}%` }}
            />
          </span>
          <span className="bb-val num" role="cell">
            {signedPct(r.value)}
          </span>
        </div>
      ))}
    </div>
  );
}
