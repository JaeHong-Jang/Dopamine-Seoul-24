// 시간대 꺾은선 차트: 30분 단위 예측 중앙값 꺾은선 + p10~p90 신뢰 영역 띠 + 평소 점선 + 연장 권장 구간 + 호버 십자선
import { useState, type MouseEvent } from 'react';
import type { Slot } from '../../data/types';
import { useWidth } from './useWidth';
import { toMin } from '../../lib/analysis';
import { usualLabel } from '../../data';
import { nf, signedPct } from '../../lib/format';
import './charts.css';

interface Props {
  series: Slot[];
  highlight?: { from: string; to: string } | null; // 연장 권장 구간
  height?: number;
  compact?: boolean;
}

// 30분 뒤 시각
function plus30(hhmm: string) {
  const m = (toMin(hhmm) + 30) % (24 * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function TimeBand({ series, highlight, height = 190, compact = false }: Props) {
  const [ref, W] = useWidth<HTMLElement>(400);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const H = height;
  const padL = 36;
  const padR = 14;
  const padT = 18;
  const padB = 26;
  const max = Math.max(...series.map((s) => Math.max(s.p90, s.baseline)), 10) * 1.12;
  const x = (i: number) => padL + ((W - padL - padR) * i) / Math.max(1, series.length - 1);
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / max);
  const stepX = (W - padL - padR) / Math.max(1, series.length - 1);

  // 눈금 3개 (0, 중간, 최대)
  const midTick = Math.round(max / 2 / 10) * 10;
  const topTick = Math.round((max * 0.9) / 10) * 10;
  const ticks = [0, midTick, topTick];

  // p10~p90 신뢰 영역 폴리곤 경로
  const upperPts = series.map((s, i) => `${x(i).toFixed(1)},${y(s.p90).toFixed(1)}`).join(' L');
  const lowerPts = [...series]
    .reverse()
    .map((s, idx) => {
      const i = series.length - 1 - idx;
      return `${x(i).toFixed(1)},${y(s.p10).toFixed(1)}`;
    })
    .join(' L');
  const bandPath = `M${upperPts} L${lowerPts} Z`;

  // 중앙값(p50) 꺾은선 & 평소 점선
  const p50Path = series.map((s, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(s.p50).toFixed(1)}`).join(' ');
  const basePath = series.map((s, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(s.baseline).toFixed(1)}`).join(' ');

  // 연장 권장 구간 X 좌표 계산
  const hiIndices = highlight
    ? series
        .map((s, i) => ({ s, i }))
        .filter(({ s }) => toMin(s.time) >= toMin(highlight.from) && toMin(s.time) < toMin(highlight.to))
        .map(({ i }) => i)
    : [];
  const hiRect =
    hiIndices.length > 0
      ? {
          x: Math.max(padL, x(hiIndices[0]) - stepX * 0.4),
          w: Math.min(W - padR, x(hiIndices[hiIndices.length - 1]) + stepX * 0.4) - Math.max(padL, x(hiIndices[0]) - stepX * 0.4),
        }
      : null;

  const onMove = (e: MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W;
    const ratio = (relX - padL) / Math.max(1, W - padL - padR);
    const i = Math.round(Math.min(1, Math.max(0, ratio)) * (series.length - 1));
    setHoverIdx(i);
  };

  const active = hoverIdx !== null ? series[hoverIdx] : null;
  const diffPct = active && active.baseline > 0 ? Math.round(((active.p50 - active.baseline) / active.baseline) * 100) : null;

  return (
    <figure className="chart timeband" ref={ref} onMouseLeave={() => setHoverIdx(null)}>
      <div className="chart-readout" aria-live="polite">
        {active ? (
          <>
            <strong className="num">
              {active.time}~{plus30(active.time)}
            </strong>
            <span className="num">
              예상 {nf.format(active.p50)}명 (범위 {nf.format(active.p10)}~{nf.format(active.p90)})
            </span>
            {diffPct !== null && (
              <span className={`num cr-delta ${diffPct >= 15 ? 'up' : ''}`}>평소 대비 {signedPct(diffPct)}</span>
            )}
          </>
        ) : (
          <span className="cr-hint">그래프에 마우스를 올리면 30분별 예상 인원이 표시됩니다</span>
        )}
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="시간대별 예상 통행 인원 꺾은선 그래프" onMouseMove={onMove}>
        {/* 가로 눈금 */}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={padL} x2={W - padR} y1={y(t)} y2={y(t)} className="grid" />
            <text x={padL - 6} y={y(t) + 4} className="tick" textAnchor="end">
              {t}
            </text>
          </g>
        ))}

        {/* 연장 영업 권장 하이라이트 영역 */}
        {hiRect && (
          <g>
            <rect x={hiRect.x} y={padT - 8} width={hiRect.w} height={H - padT - padB + 8} className="hi" rx={8} />
            <text x={hiRect.x + hiRect.w / 2} y={padT + 4} className="tb-hi-lbl" textAnchor="middle">
              연장 권장
            </text>
          </g>
        )}

        {/* p10~p90 예측 신뢰 영역 띠 */}
        <path d={bandPath} className="band-area" />

        {/* 평소 요일 기준 점선 */}
        <path d={basePath} className="baseline" />

        {/* 예상 중앙값 꺾은선 */}
        <path d={p50Path} className="tb-line" />

        {/* 데이터 포인트 */}
        {series.map((s, i) => {
          const isHover = hoverIdx === i;
          return (
            <g key={s.time}>
              <circle
                cx={x(i)}
                cy={y(s.p50)}
                r={isHover ? 5.5 : 3.2}
                className={`tb-pt ${isHover ? 'is-hover' : ''}`}
              />
              {(i % 2 === 0 || !compact) && (
                <text x={x(i)} y={H - 6} className={`tick ${isHover ? 'strong' : ''}`} textAnchor="middle">
                  {s.time.endsWith(':00') ? `${s.time.slice(0, 2)}시` : ''}
                </text>
              )}
            </g>
          );
        })}

        {/* 호버 십자선 */}
        {hoverIdx !== null && (
          <g className="lc-crosshair">
            <line x1={x(hoverIdx)} x2={x(hoverIdx)} y1={padT} y2={H - padB} className="lc-cross-line" />
            <circle cx={x(hoverIdx)} cy={y(series[hoverIdx].baseline)} r={4} className="tb-base-pt" />
            <circle cx={x(hoverIdx)} cy={y(series[hoverIdx].p50)} r={5.5} className="tb-pt is-hover" />
          </g>
        )}
      </svg>

      <figcaption className="legend">
        <span>
          <span className="k k-ln-forecast" /> 예상 추이 (중앙값)
        </span>
        <span>
          <span className="k k-band" /> 예측 범위 (10~90%)
        </span>
        <span>
          <span className="k k-base" /> {usualLabel}
        </span>
      </figcaption>
    </figure>
  );
}
