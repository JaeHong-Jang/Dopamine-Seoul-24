// 대시보드 우측 패널 — 보상 실험 탭: 할인 보상·추가 유입률·객단가 시뮬레이터 (가정 표시)
import { useState } from 'react';
import { alleyById, forecastFile, site } from '../../data';
import { toMin } from '../../lib/analysis';
import { nf } from '../../lib/format';
import { KindTag } from '../../components/evidence/Evidence';

const WINDOW = { from: '21:00', to: '23:00' };

interface Props {
  alleyId: string;
  onSelectAlley: (id: string) => void;
}

export function WhatIfDrawer({ alleyId, onSelectAlley }: Props) {
  const [amount, setAmount] = useState(2000);
  const [uptakePct, setUptakePct] = useState(2);
  const [avgSpend, setAvgSpend] = useState(15000);
  const conv = forecastFile.assumptions.conversion;

  const pickPreset = (v: number) => {
    setAmount(v);
    setUptakePct(Math.round(v / 1000));
  };

  const rows = site.alleys.map((a) => {
    const series = forecastFile.alleys.find((x) => x.alleyId === a.id)?.series ?? [];
    const passers = series
      .filter((s) => toMin(s.time) >= toMin(WINDOW.from) && toMin(s.time) < toMin(WINDOW.to))
      .reduce((acc, s) => acc + s.p50, 0);
    const off = Math.round(passers * conv);
    const on = Math.round(passers * (conv + (amount === 0 ? 0 : uptakePct / 100)));
    const added = Math.max(0, on - off);
    return { alley: a, passers, off, on, added, minBudget: added * amount, estSales: added * avgSpend };
  });

  const cur = rows.find((r) => r.alley.id === alleyId) ?? rows[0];
  const max = Math.max(cur.on, cur.off, 1);

  return (
    <div className="drawer-stack">
      <div className="d-card">
        <div className="d-card-head">
          <h3 className="d-card-title">{alleyById(alleyId)?.name} 보상 시뮬레이터</h3>
          <KindTag kind="assumption" />
        </div>

        <p className="d-card-k">방문 인증 할인 금액</p>
        <div className="mini-seg" role="group" aria-label="보상 금액">
          {[0, 2000, 3000, 5000].map((v) => (
            <button key={v} type="button" aria-pressed={amount === v} onClick={() => pickPreset(v)}>
              {v === 0 ? '없음' : `${nf.format(v)}원`}
            </button>
          ))}
        </div>

        <label className="wi-slider">
          <div className="wi-slider-top">
            <span>추가 유입률 가정</span>
            <strong className="num">+{amount === 0 ? 0 : uptakePct}%p</strong>
          </div>
          <input
            type="range"
            min={0}
            max={8}
            step={1}
            disabled={amount === 0}
            value={amount === 0 ? 0 : uptakePct}
            onChange={(e) => setUptakePct(Number(e.target.value))}
          />
        </label>

        <label className="wi-slider">
          <div className="wi-slider-top">
            <span>1인 평균 결제액 가정</span>
            <strong className="num">{nf.format(avgSpend)}원</strong>
          </div>
          <input
            type="range"
            min={8000}
            max={30000}
            step={1000}
            value={avgSpend}
            onChange={(e) => setAvgSpend(Number(e.target.value))}
          />
        </label>

        <div className="wi-bars">
          <div className="wi-bar-col">
            <div className="wi-bar off" style={{ height: `${Math.max(12, (cur.off / max) * 86)}px` }} />
            <strong className="num">{nf.format(cur.off)}명</strong>
            <span>보상 없음</span>
          </div>
          <div className="wi-bar-col">
            <div className="wi-bar on" style={{ height: `${Math.max(12, (cur.on / max) * 86)}px` }} />
            <strong className="num">{nf.format(cur.on)}명</strong>
            <span>{amount === 0 ? '보상 없음' : `${nf.format(amount)}원`}</span>
          </div>
        </div>

        <div className="wi-kpis">
          <div>
            <span>추가 손님</span>
            <strong className="num">+{nf.format(cur.added)}명</strong>
          </div>
          <div>
            <span>추가 소비 추정</span>
            <strong className="num">{nf.format(cur.estSales)}원</strong>
          </div>
        </div>
      </div>

      <div className="d-card">
        <p className="d-card-k">같은 조건 골목 4곳 비교 (21:00~23:00)</p>
        <table className="d-tbl">
          <thead>
            <tr>
              <th>골목</th>
              <th>추가 손님</th>
              <th>추가 소비</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.alley.id} aria-selected={r.alley.id === alleyId} onClick={() => onSelectAlley(r.alley.id)}>
                <td>{r.alley.name}</td>
                <td className="num strong">+{nf.format(r.added)}명</td>
                <td className="num">{nf.format(r.estSales)}원</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
