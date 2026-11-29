// 가벼운 SVG 야간 지도: 동대문·DDP 실지형(청계천·도로·지하철·거리 원) 위에 250m 격자 증감을 겹친다
import type { Alley, Cell, LngLat, Place } from '../../data/types';
import { deltaColor, signedPct } from '../../lib/format';
import { CHEONGGYECHEON, LANDMARKS, ROADS, STATION_LINES, SUBWAY_LINES } from './dongdaemunMap';
import { toMeters } from './geo';
import { useWidth } from '../charts/useWidth';
import './map.css';

// 발표 모드 여부 (이름표 크기)
const present = () => document.documentElement.classList.contains('present');

// 역 이름표 방향 (겹치지 않게 위치별 오프셋)
const STATION_ANCHOR: Record<string, { dx: number; dy: number; anchor: 'start' | 'end' | 'middle' }> = {
  'st-ddp': { dx: 18, dy: 72, anchor: 'start' },
  'st-dongdaemun': { dx: 34, dy: 14, anchor: 'start' },
  'st-sindang': { dx: 34, dy: 14, anchor: 'start' },
};

// 골목 이름표 방향 (역·행사장과 겹치지 않게)
const ALLEY_ANCHOR: Record<string, { dx: number; dy: number; anchor: 'start' | 'end' | 'middle' }> = {
  'al-gwanghui': { dx: -32, dy: -26, anchor: 'end' },
  'al-sindang': { dx: 0, dy: 64, anchor: 'middle' },
  'al-jangchung': { dx: 0, dy: 62, anchor: 'middle' },
  'al-changsin': { dx: 26, dy: -22, anchor: 'start' },
};

interface Props {
  cells: Cell[];
  cellSizeM: number;
  values: Record<string, number>;
  venue: { name: string; lngLat: LngLat };
  stations: Place[];
  alleys?: Alley[];
  detour?: { alley: Alley; congestedStation: Place; altStation: Place } | null;
  labels?: boolean;
  compact?: boolean;
  ariaLabel: string;
}

// 평면 미터 기준 좌표계로 경로 생성
function toPath(pts: [number, number][], sx: (x: number) => number, sy: (y: number) => number, close = false) {
  const d = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join(' ');
  return close ? `${d} Z` : d;
}

export function MiniGrid({
  cells,
  cellSizeM,
  values,
  venue,
  stations,
  alleys = [],
  detour = null,
  labels = true,
  compact = false,
  ariaLabel,
}: Props) {
  const pts = cells.map((c) => toMeters(venue.lngLat, c.center));
  const half = cellSizeM / 2;
  // 중심 2.1km 영역에 집중해 주변 공백(빈 바둑판)을 줄이고 동대문 지형이 잘 보이게 한다
  const span = compact ? 1150 : 1220;
  const minX = -span;
  const maxX = span;
  const minY = -span * 0.78;
  const maxY = span * 0.78;
  const W = maxX - minX;
  const H = maxY - minY;
  const sx = (x: number) => x - minX;
  const sy = (y: number) => maxY - y;
  const [vx, vy] = [0, 0];

  // 화면 1px이 몇 m인지: SVG 안 글자를 실제 화면 px 기준으로 여유 있게 맞춘다
  const [ref, px] = useWidth<HTMLDivElement>(640);
  const mPerPx = W / Math.max(px, 280);
  const baseFs = (present() ? 15.2 : 13.4) * mPerPx;
  const smallFs = (present() ? 14.8 : 12.8) * mPerPx;
  const showLabels = labels && px >= 360;

  // 셀별 투명도: 평소와 비슷하면 지도가 보이게 아주 옅게, 증가할수록 또렷하게
  const cellOpacity = (v: number) => {
    if (v <= -8) return 0.58;
    if (v < 5) return 0;
    if (v < 15) return 0.42;
    if (v < 35) return 0.62;
    if (v < 70) return 0.76;
    if (v < 130) return 0.86;
    return 0.94;
  };

  const toM = (p: LngLat) => toMeters(venue.lngLat, p);

  return (
    <div ref={ref} className="minigrid-wrap">
      <svg className="minigrid" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel}>
        <defs>
          <radialGradient id="mg-vignette" cx="50%" cy="50%" r="70%">
            <stop offset="60%" stopColor="#0f141d" stopOpacity="0" />
            <stop offset="100%" stopColor="#080b10" stopOpacity="0.65" />
          </radialGradient>
          <clipPath id="mg-clip">
            <rect width={W} height={H} />
          </clipPath>
        </defs>

        <g clipPath="url(#mg-clip)">
          {/* 밤 도시 바탕 */}
          <rect width={W} height={H} fill="#0c1018" />

          {/* 공원 녹지 (훈련원·장충단·낙산) */}
          {LANDMARKS.filter((l) => l.kind === 'park').map((lm) => (
            <path
              key={lm.id}
              d={toPath(lm.coords.map(toM), sx, sy, true)}
              fill="#13221c"
              stroke="#1c342b"
              strokeWidth={4}
            />
          ))}

          {/* 청계천 물길 */}
          <path
            d={toPath(CHEONGGYECHEON.map(toM), sx, sy)}
            fill="none"
            stroke="#1a3b5c"
            strokeWidth={22}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d={toPath(CHEONGGYECHEON.map(toM), sx, sy)}
            fill="none"
            stroke="#2a5a88"
            strokeWidth={7}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* 서울 동대문 실제 도로망 */}
          {ROADS.map((r) => (
            <path
              key={r.id}
              d={toPath(r.coords.map(toM), sx, sy)}
              fill="none"
              stroke={r.kind === 'arterial' ? '#252f42' : r.kind === 'secondary' ? '#1b2231' : '#2a3040'}
              strokeWidth={r.kind === 'arterial' ? 16 : r.kind === 'secondary' ? 9 : 6}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}

          {/* 지하철 노선 (은은한 야간 톤) */}
          {SUBWAY_LINES.map((l) => (
            <path
              key={l.id}
              d={toPath(l.coords.map(toM), sx, sy)}
              fill="none"
              stroke={l.color}
              strokeOpacity={0.38}
              strokeWidth={5}
              strokeDasharray="16 10"
              strokeLinecap="round"
            />
          ))}

          {/* 250m 격자: 변화가 있는 격자만 달빛 톤으로 은은히 채워 도로망이 비쳐 보이게 */}
          {cells.map((c, i) => {
            const v = values[c.id] ?? 0;
            const op = cellOpacity(v);
            if (op === 0) {
              return (
                <rect
                  key={c.id}
                  x={sx(pts[i][0]) - half + 4}
                  y={sy(pts[i][1]) - half + 4}
                  width={cellSizeM - 8}
                  height={cellSizeM - 8}
                  rx={16}
                  fill="none"
                  stroke="#1c2330"
                  strokeOpacity={0.32}
                  strokeWidth={2.5}
                />
              );
            }
            return (
              <rect
                key={c.id}
                x={sx(pts[i][0]) - half + 6}
                y={sy(pts[i][1]) - half + 6}
                width={cellSizeM - 12}
                height={cellSizeM - 12}
                rx={20}
                fill={deltaColor(v)}
                fillOpacity={op}
                stroke={deltaColor(v)}
                strokeOpacity={Math.min(1, op + 0.15)}
                strokeWidth={3}
              />
            );
          })}

          {/* 행사장 기준 거리 동심원 (250m, 500m, 1km) */}
          {[250, 500, 1000].map((r) => (
            <g key={r}>
              <circle
                cx={sx(vx)}
                cy={sy(vy)}
                r={r}
                fill="none"
                stroke="#8da0bf"
                strokeOpacity={r === 500 ? 0.32 : 0.2}
                strokeWidth={3.5}
                strokeDasharray="14 14"
              />
              {showLabels && !compact && (
                <text
                  x={sx(vx) - r * 0.72}
                  y={sy(vy) - r * 0.72}
                  className="mg-ring-label"
                  fontSize={smallFs}
                  textAnchor="end"
                >
                  {r >= 1000 ? '1km' : `${r}m`}
                </text>
              )}
            </g>
          ))}

          {/* DDP 건축물 실루엣 */}
          {LANDMARKS.filter((l) => l.kind === 'ddp').map((lm) => (
            <path
              key={lm.id}
              d={toPath(lm.coords.map(toM), sx, sy, true)}
              fill="#ffffff"
              fillOpacity={0.18}
              stroke="#ffffff"
              strokeWidth={6}
            />
          ))}

          {/* 우회 분산 동선 (예보 화면 전용) */}
          {detour && (() => {
            const p0 = toM(venue.lngLat);
            const p1 = toM(detour.alley.lngLat);
            const p2 = toM(detour.altStation.lngLat);
            const pc = toM(detour.congestedStation.lngLat);
            return (
              <g>
                {/* 혼잡 역으로 가는 기본 짧은 경로 (붉은 점선) */}
                <path
                  d={toPath([p0, pc], sx, sy)}
                  fill="none"
                  stroke="#ef4444"
                  strokeWidth={10}
                  strokeDasharray="14 10"
                  strokeLinecap="round"
                />
                {/* 골목 경유 우회 경로 (파란 실선) */}
                <path
                  d={toPath([p0, p1, p2], sx, sy)}
                  fill="none"
                  stroke="#38bdf8"
                  strokeWidth={13}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx={sx(pc[0])} cy={sy(pc[1])} r={78} fill="#ef4444" fillOpacity={0.22} stroke="#ef4444" strokeWidth={5} />
              </g>
            );
          })()}

          {/* 주변 골목 마커 */}
          {alleys.map((a) => {
            const [x, y] = toM(a.lngLat);
            const v = values[a.cellId];
            const pos = ALLEY_ANCHOR[a.id] ?? { dx: 24, dy: 10, anchor: 'start' as const };
            const isDetour = detour?.alley.id === a.id;
            return (
              <g key={a.id}>
                <circle
                  cx={sx(x)}
                  cy={sy(y)}
                  r={isDetour ? 34 : 24}
                  fill={isDetour ? '#38bdf8' : '#151922'}
                  stroke={isDetour ? '#ffffff' : '#f5b83d'}
                  strokeWidth={8}
                />
                {showLabels && (
                  <text
                    x={sx(x) + pos.dx}
                    y={sy(y) + pos.dy}
                    className={isDetour ? 'mg-label mg-alley-detour' : 'mg-label mg-alley'}
                    fontSize={smallFs}
                    textAnchor={pos.anchor}
                  >
                    {a.name}
                    {typeof v === 'number' && !compact ? ` ${signedPct(v)}` : ''}
                  </text>
                )}
              </g>
            );
          })}

          {/* 지하철역 마커 */}
          {stations.map((s) => {
            const [x, y] = toM(s.lngLat);
            const pos = STATION_ANCHOR[s.id] ?? { dx: 34, dy: 12, anchor: 'start' as const };
            const isHot = detour?.congestedStation.id === s.id;
            const isAlt = detour?.altStation.id === s.id;
            const lines = STATION_LINES[s.id] ?? [];
            return (
              <g key={s.id}>
                <circle
                  cx={sx(x)}
                  cy={sy(y)}
                  r={24}
                  fill={isHot ? '#ef4444' : isAlt ? '#38bdf8' : '#ffffff'}
                  stroke="#0c1018"
                  strokeWidth={6}
                />
                {lines[0] && !isHot && !isAlt && <circle cx={sx(x)} cy={sy(y)} r={10} fill={lines[0].color} />}
                {showLabels && (
                  <text
                    x={sx(x) + pos.dx}
                    y={sy(y) + pos.dy}
                    className={`mg-label ${isHot ? 'mg-hot' : isAlt ? 'mg-alt' : ''}`}
                    fontSize={baseFs}
                    textAnchor={pos.anchor}
                  >
                    {s.name}
                  </text>
                )}
              </g>
            );
          })}

          {/* 청계천 지명 (큰 화면에서만) */}
          {showLabels && !compact && (
            <text x={sx(-720)} y={sy(355)} className="mg-water-label" fontSize={smallFs}>
              청계천
            </text>
          )}

          {/* 행사장 중심 표시 */}
          <circle cx={sx(vx)} cy={sy(vy)} r={56} fill="#ffffff" fillOpacity={0.12} />
          <circle cx={sx(vx)} cy={sy(vy)} r={30} fill="#ffffff" stroke="#0c1018" strokeWidth={8} />
          {showLabels && (
            <text x={sx(vx) + 46} y={sy(vy) - 42} className="mg-label strong" fontSize={baseFs}>
              {venue.name}
            </text>
          )}

          {/* 가장자리 은은한 비네팅 */}
          <rect width={W} height={H} fill="url(#mg-vignette)" pointerEvents="none" />
        </g>
      </svg>
    </div>
  );
}
