// 가정 실험 (F7): 골목 보상 시뮬레이터 (보상 금액·추가 유입률 조정 + 전체 골목 비교). 계수는 모두 가정
import { useState } from 'react';
import { alleyById, forecastFile, site } from '../../data';
import { toMin } from '../../lib/analysis';
import { nf } from '../../lib/format';
import { KindTag } from '../../components/evidence/Evidence';

// 보상 금액별 기본 추가 방문 비율 (가정: 본선 모의화폐 실험으로 실측할 값)
const DEFAULT_UPTAKE = (amount: number) => Math.round((amount / 1000) * 1) / 100; // 1,000원당 +1%p (최대 10%p)
const WINDOW = { from: '21:00', to: '23:00' };

export function WhatIf() {
  const [alleyId, setAlleyId] = useState(site.alleys[0].id);
  const [amount, setAmount] = useState<number>(2000);
  const [uptakePct, setUptakePct] = useState<number>(2); // %p 가정
  const [avgSpend, setAvgSpend] = useState<number>(15000); // 객단가 가정

  const conv = forecastFile.assumptions.conversion;

  // 보상 프리셋 선택 시 기본 유입률 가정도 함께 조정
  const pickPreset = (v: number) => {
    setAmount(v);
    setUptakePct(Math.round(DEFAULT_UPTAKE(v) * 100));
  };

  // 전체 골목 계산
  const allRows = site.alleys.map((a) => {
    const series = forecastFile.alleys.find((x) => x.alleyId === a.id)?.series ?? [];
    const passers = series
      .filter((s) => toMin(s.time) >= toMin(WINDOW.from) && toMin(s.time) < toMin(WINDOW.to))
      .reduce((acc, s) => acc + s.p50, 0);
    const off = Math.round(passers * conv);
    const on = Math.round(passers * (conv + (amount === 0 ? 0 : uptakePct / 100)));
    const added = Math.max(0, on - off);
    const costAddedOnly = added * amount;
    const estSales = added * avgSpend;
    return { alley: a, passers, off, on, added, costAddedOnly, estSales };
  });

  const cur = allRows.find((r) => r.alley.id === alleyId) ?? allRows[0];
  const max = Math.max(cur.on, cur.off, 1);

  return (
    <section className="container d-page">
      <header className="d-head">
        <p className="eyebrow-dark">
          가정 실험 <KindTag kind="assumption" />
        </p>
        <h1 className="d-title">이 골목에 보상을 주면 손님이 얼마나 늘까요</h1>
        <p className="muted">
          통행 예측(p50)에 가정한 비율을 곱해 예산 대비 효과를 가늠해 봅니다. 아래 비율과 객단가는 실측 전 가정이며, 본선 현장 실험에서 실제 값으로 바꿉니다.
        </p>
      </header>

      <div className="d-grid">
        <div className="card card-alt">
          <h2 className="card-title">조건 설정</h2>
          <p className="field-label">골목 선택</p>
          <div className="seg wrap" role="group" aria-label="골목">
            {site.alleys.map((a) => (
              <button key={a.id} type="button" aria-pressed={a.id === alleyId} onClick={() => setAlleyId(a.id)}>
                {a.name}
              </button>
            ))}
          </div>

          <p className="field-label">보상 금액 (방문 인증 시 할인)</p>
          <div className="seg" role="group" aria-label="보상 금액 빠른 선택">
            {[0, 2000, 3000, 5000].map((v) => (
              <button key={v} type="button" aria-pressed={v === amount} onClick={() => pickPreset(v)}>
                {v === 0 ? '없음' : `${nf.format(v)}원`}
              </button>
            ))}
          </div>

          <div className="sim-sliders">
            <label className="sim-slider">
              <div className="sim-slider-head">
                <span>
                  보상으로 더 들어오는 비율 <KindTag kind="assumption" />
                </span>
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

            <label className="sim-slider">
              <div className="sim-slider-head">
                <span>
                  손님 1인 평균 결제액 <KindTag kind="assumption" />
                </span>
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
          </div>

          <table className="tbl tbl-plain" style={{ marginTop: 16 }}>
            <tbody>
              <tr>
                <th scope="row">
                  {WINDOW.from}~{WINDOW.to} 통행 예측
                </th>
                <td className="num">{nf.format(cur.passers)}명</td>
                <td>
                  <KindTag kind="forecast" />
                </td>
              </tr>
              <tr>
                <th scope="row">평소 들어오는 비율</th>
                <td className="num">{Math.round(conv * 100)}%</td>
                <td>
                  <KindTag kind="assumption" />
                </td>
              </tr>
              <tr>
                <th scope="row">추가 손님 예상</th>
                <td className="num strong">+{nf.format(cur.added)}명</td>
                <td>
                  <KindTag kind="assumption" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="card card-alt">
          <h2 className="card-title">
            {alleyById(alleyId)!.name} · {WINDOW.from}~{WINDOW.to} 예상 손님
          </h2>
          <div className="onoff">
            <div className="onoff-col">
              <div className="onoff-bar off" style={{ height: `${(cur.off / max) * 100}%` }} />
              <p className="onoff-val num">{nf.format(cur.off)}명</p>
              <p className="caption">보상 없음</p>
            </div>
            <div className="onoff-col">
              <div className="onoff-bar on" style={{ height: `${(cur.on / max) * 100}%` }} />
              <p className="onoff-val num">{nf.format(cur.on)}명</p>
              <p className="caption">{amount === 0 ? '보상 없음' : `${nf.format(amount)}원 보상`}</p>
            </div>
          </div>

          <div className="sim-kpis">
            <div className="sim-kpi">
              <span className="caption">추가 손님 보상비 (최소)</span>
              <strong className="num">{nf.format(cur.costAddedOnly)}원</strong>
            </div>
            <div className="sim-kpi">
              <span className="caption">추가 예상 소비액</span>
              <strong className="num">{nf.format(cur.estSales)}원</strong>
            </div>
          </div>

          <p className="muted small" style={{ marginTop: 12 }}>
            원래 오던 손님({nf.format(cur.off)}명)도 보상을 쓰면 실제 구청 예산은 최대 {nf.format(cur.on * amount)}원까지 늘어납니다.
          </p>
        </div>
      </div>

      {/* 전체 골목 비교표 */}
      <div className="card card-alt">
        <div className="card-head-row">
          <h2 className="card-title">같은 조건으로 골목 4곳 비교하기</h2>
          <KindTag kind="assumption" />
        </div>
        <table className="tbl">
          <thead>
            <tr>
              <th scope="col">골목</th>
              <th scope="col">21~23시 통행 예측</th>
              <th scope="col">보상 없음</th>
              <th scope="col">{amount === 0 ? '보상 없음' : `${nf.format(amount)}원 보상`}</th>
              <th scope="col">추가 손님</th>
              <th scope="col">추가 소비 추정</th>
            </tr>
          </thead>
          <tbody>
            {allRows.map((r) => (
              <tr key={r.alley.id} aria-selected={r.alley.id === alleyId} onClick={() => setAlleyId(r.alley.id)}>
                <th scope="row">
                  <button type="button" className="linklike" onClick={() => setAlleyId(r.alley.id)}>
                    {r.alley.name}
                  </button>
                </th>
                <td className="num">{nf.format(r.passers)}명</td>
                <td className="num">{nf.format(r.off)}명</td>
                <td className="num strong">{nf.format(r.on)}명</td>
                <td className="num strong">+{nf.format(r.added)}명</td>
                <td className="num">{nf.format(r.estSales)}원</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
