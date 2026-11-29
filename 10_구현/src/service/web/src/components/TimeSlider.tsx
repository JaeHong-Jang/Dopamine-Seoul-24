// 시간 막대: 끌어서 시각을 고르고, 재생 버튼으로 10분씩 넘긴다
import { useEffect } from 'react';
import { toMin } from '../lib/analysis';
import './timeslider.css';

interface Props {
  times: string[];
  index: number;
  onChange: (i: number) => void;
  playing: boolean;
  onPlayingChange: (p: boolean) => void;
  endTime: string; // 행사 종료 시각 (막대 위 표시)
  speed: 1 | 4;
  onSpeedChange: (s: 1 | 4) => void;
}

export function TimeSlider({ times, index, onChange, playing, onPlayingChange, endTime, speed, onSpeedChange }: Props) {
  // 재생 중이면 일정 간격으로 다음 시각
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => {
      onChange(index + 1 >= times.length ? 0 : index + 1);
    }, 700 / speed);
    return () => window.clearInterval(id);
  }, [playing, index, times.length, onChange, speed]);

  const endIdx = times.indexOf(endTime);
  const rel = toMin(times[index]) - toMin(endTime);
  const relText = rel === 0 ? '행사 종료' : rel > 0 ? `종료 후 ${rel}분` : `종료 ${-rel}분 전`;

  return (
    <div className="tslider">
      <button
        type="button"
        className="ts-play"
        onClick={() => onPlayingChange(!playing)}
        aria-label={playing ? '멈춤' : '재생'}
      >
        {playing ? (
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <rect x="3" y="2" width="3.5" height="12" rx="1" fill="currentColor" />
            <rect x="9.5" y="2" width="3.5" height="12" rx="1" fill="currentColor" />
          </svg>
        ) : (
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M4 2.5v11l9-5.5z" fill="currentColor" />
          </svg>
        )}
      </button>
      <div className="ts-main">
        <div className="ts-head">
          <span className="ts-time num">{times[index]}</span>
          <span className="ts-rel">{relText}</span>
        </div>
        <div className="ts-track">
          <input
            type="range"
            min={0}
            max={times.length - 1}
            value={index}
            onChange={(e) => onChange(Number(e.target.value))}
            aria-label="시각 고르기"
            aria-valuetext={`${times[index]}, ${relText}`}
          />
          {endIdx >= 0 && (
            <span className="ts-end" style={{ left: `${(endIdx / (times.length - 1)) * 100}%` }}>
              <span>종료 {endTime}</span>
            </span>
          )}
        </div>
        <div className="ts-ticks">
          <span>{times[0]}</span>
          <span>{times[times.length - 1]}</span>
        </div>
      </div>
      <div className="seg ts-speed" role="group" aria-label="재생 속도">
        {[1, 4].map((s) => (
          <button key={s} type="button" aria-pressed={speed === s} onClick={() => onSpeedChange(s as 1 | 4)}>
            {s}배
          </button>
        ))}
      </div>
    </div>
  );
}
