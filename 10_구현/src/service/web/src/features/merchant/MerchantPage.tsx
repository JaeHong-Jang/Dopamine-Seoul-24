// 상인 앱: 휴대폰에서는 화면 전체, PC에서는 휴대폰 틀 안에 띄우고 옆에 설명·골목 빠른 전환을 둔다
import { useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useSearchParams } from 'react-router';
import { site } from '../../data';
import { Tonight } from './Tonight';
import { Coach } from './Coach';
import { Past } from './Past';
import './merchant.css';

export function MerchantPage() {
  const [params, setParams] = useSearchParams();
  const initialAlley = params.get('alley');
  const validInitial = site.alleys.some((a) => a.id === initialAlley) ? initialAlley! : site.alleys[0].id;
  const [alleyId, setAlleyId] = useState(validInitial);

  useEffect(() => {
    const q = params.get('alley');
    if (q && site.alleys.some((a) => a.id === q) && q !== alleyId) {
      setAlleyId(q);
    }
  }, [params, alleyId]);

  const changeAlley = (id: string) => {
    setAlleyId(id);
    setParams({ alley: id }, { replace: true });
  };

  return (
    <div className="m-stage">
      <aside className="m-side">
        <p className="eyebrow-dark">상인 화면</p>
        <h1 className="m-side-title">
          저녁 준비하면서
          <br />
          한 번 보는 화면
        </h1>
        <p className="muted">
          지도도, 어려운 그래프도 없어요. 오늘 밤 몇 시에 몇 명이 우리 골목을 지나가는지, 내 가게 마감 시간에 맞춰 무엇을 하면 좋을지 하나만 알려 드려요.
        </p>

        <div className="m-side-picker">
          <p className="field-label">골목 바꿔 보기</p>
          <div className="m-alley-grid" role="group" aria-label="골목 빠른 전환">
            {site.alleys.map((a) => (
              <button key={a.id} type="button" aria-pressed={a.id === alleyId} onClick={() => changeAlley(a.id)}>
                {a.name}
              </button>
            ))}
          </div>
        </div>

        <ul className="m-side-list">
          <li>
            <strong>오늘 밤</strong> 평소 마감 시각에 맞춘 연장 제안과 30분별 예상 인원
          </li>
          <li>
            <strong>코치</strong> 궁금한 걸 물으면 예측 숫자를 그대로 인용해 답해요. 숫자는 매번 자동 검사해요
          </li>
          <li>
            <strong>지난 행사</strong> 지난 행사 때 우리 골목이 실제로 얼마나 붐볐는지
          </li>
        </ul>
        <p className="caption">휴대폰으로 열면 이 화면이 그대로 보여요.</p>
      </aside>

      <div className="phone">
        <div className="phone-screen">
          <header className="m-head">
            <Link to="/" className="m-back" aria-label="소개로">
              ‹
            </Link>
            <label className="m-alley">
              <span className="visually-hidden">우리 골목</span>
              <select value={alleyId} onChange={(e) => changeAlley(e.target.value)}>
                {site.alleys.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <span className="m-today">오늘</span>
          </header>

          <div className="m-body">
            <Routes>
              <Route index element={<Tonight key={alleyId} alleyId={alleyId} />} />
              <Route path="coach" element={<Coach key={alleyId} alleyId={alleyId} />} />
              <Route path="past" element={<Past alleyId={alleyId} />} />
            </Routes>
          </div>

          <nav className="m-tabs" aria-label="상인 화면 메뉴">
            <NavLink to={`/m?alley=${alleyId}`} end>
              오늘 밤
            </NavLink>
            <NavLink to={`/m/coach?alley=${alleyId}`}>코치에게 묻기</NavLink>
            <NavLink to={`/m/past?alley=${alleyId}`}>지난 행사</NavLink>
          </nav>
        </div>
      </div>
    </div>
  );
}
