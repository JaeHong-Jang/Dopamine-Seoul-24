// 시간 축 선 그래프: 여러 선 + 기준선(임계값) + 세로 표시(행사 종료) + 마우스 오버 십자선 읽기
import { useState, type MouseEvent } from 'react';
import { useWidth } from './useWidth';
import './charts.css';

export interface Line {
  id: string;
  label: string;
  values: number[];
  style: 'measured' | 'forecast' | 'baseline' | 'accent' | 'muted';
}

interface Props {
  times: string[];
  lines: Line[];
  markers?: { at: string; label: string }[];
  threshold?: { value: number; label: string };
  unit?: string;
  height?: number;
  ariaLabel: string;
}

export function LineChart({ times, lines, markers = [], threshold, unit = '', height = 220, ariaLabel }: Props) {
  const [ref, W] = useWidth<HTMLElement>(640);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const H = height;
  const padL = 48;
  const padR = 14;
  const padT = 16;
  const padB = 28;
  const all = lines.flatMap((l) => l.values).concat(threshold ? [threshold.value] : []);
  const lo = Math.min(0, ...all);
  const hi = Math.max(...all, 1) * 1.1;
  const x = (i: number) => padL + ((W - padL - padR) * i) / Math.max(1, times.length - 1);
  const y = (v: number) => padT + (H - padT - padB) * (1 - (v - lo) / (hi - lo));
  // 눈금은 앞 두 자리로 반올림해 읽기 쉽게
  const nice = (v: number) => {
    if (Math.abs(v) < 10) return Math.round(v);
    const p = 10 ** (Math.floor(Math.log10(Math.abs(v))) - 1);
    return Math.round(v / p) * p;
  };
  const ticks = [...new Set([lo, (lo + hi) / 2, hi].map(nice))];
  const idx = (t: string) => times.indexOf(t);

  const onMove = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const ratio = (relX - padL) / Math.max(1, W - padL - padR);
    const i = Math.round(Math.min(1, Math.max(0, ratio)) * (times.length - 1));
    setHoverIdx(i);
  };

  return (
    <figure className="chart linechart" ref={ref} onMouseLeave={() => setHoverIdx(null)}>
      {hoverIdx !== null && (
        <div className="chart-readout lc-readout" aria-live="polite">
          <strong className="num">{times[hoverIdx]}</strong>
          {lines.map((l) => {
            const val = l.values[hoverIdx];
            if (val === undefined) return null;
            return (
              <span key={l.id} className="num">
                <span className={`k k-ln-${l.style}`} />
                {Math.round(val).toLocaleString('ko-KR')}
                {unit}
              </span>
            );
          })}
        </div>
      )}

      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel} onMouseMove={onMove}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} className="grid" />
            <text x={padL - 6} y={y(t) + 4} className="tick" textAnchor="end">
              {t.toLocaleString('ko-KR')}
              {unit}
            </text>
          </g>
        ))}
        {times.map((t, i) =>
          t.endsWith(':00') && (W >= 420 || Number(t.slice(0, 2)) % 2 === 1) ? (
            <text key={t} x={x(i)} y={H - 8} className="tick" textAnchor="middle">
              {t.slice(0, 2)}시
            </text>
          ) : null,
        )}
        {threshold && (
          <g>
            <line x1={padL} x2={W - padR} y1={y(threshold.value)} y2={y(threshold.value)} className="threshold" />
            <text x={W - padR} y={y(threshold.value) - 6} className="tick strong" textAnchor="end">
              {threshold.label}
            </text>
          </g>
        )}
        {markers.map((m) =>
          idx(m.at) >= 0 ? (
            <g key={m.label}>
              <line x1={x(idx(m.at))} x2={x(idx(m.at))} y1={padT} y2={H - padB} className="marker" />
              <text x={x(idx(m.at)) + 4} y={padT + 10} className="tick strong">
                {m.label}
              </text>
            </g>
          ) : null,
        )}
        {lines.map((l) => (
          <path
            key={l.id}
            className={`ln ln-${l.style}`}
            d={l.values.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i)},${y(v)}`).join(' ')}
          />
        ))}
        {hoverIdx !== null && (
          <g className="lc-crosshair">
            <line x1={x(hoverIdx)} x2={x(hoverIdx)} y1={padT} y2={H - padB} className="lc-cross-line" />
            {lines.map((l) => (
              <circle key={l.id} cx={x(hoverIdx)} cy={y(l.values[hoverIdx])} r={4.5} className={`lc-dot lc-dot-${l.style}`} />
            ))}
          </g>
        )}
      </svg>
      <figcaption className="legend">
        {lines.map((l) => (
          <span key={l.id}>
            <span className={`k k-ln-${l.style}`} /> {l.label}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}
