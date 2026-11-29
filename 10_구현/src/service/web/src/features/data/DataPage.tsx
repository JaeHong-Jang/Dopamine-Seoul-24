// 데이터와 검증 (F1·F3·F9): 서울시 Open API 실시간 연동, 결합표, 실시간 수집 현황, 백테스트, 한계
import { useEffect, useState, type FormEvent } from 'react';
import { backtestFile, collectionFile, datasets, isSample } from '../../data';
import { fetchSeoulLive, saveSeoulApiKey, type SeoulLiveSnapshot } from '../../lib/agentApi';
import { mdhm, nf, signedPct } from '../../lib/format';
import { KindTag } from '../../components/evidence/Evidence';
import './data.css';

export function DataPage() {
  const base = backtestFile.models.find((x) => x.id === 'baseline');
  // 기준 모델 대비 오차 변화(%): 음수면 오차가 줄었다
  const change = (mae: number) => (base && base.mae > 0 ? signedPct(Math.round(((mae - base.mae) / base.mae) * 100)) : '—');

  const [seoul, setSeoul] = useState<SeoulLiveSnapshot | null>(null);
  const [apiKeyDraft, setApiKeyDraft] = useState('');
  const [testingKey, setTestingKey] = useState(false);

  useEffect(() => {
    let alive = true;
    fetchSeoulLive().then((snap) => {
      if (alive) setSeoul(snap);
    });
    return () => {
      alive = false;
    };
  }, []);

  const submitSeoulKey = async (e: FormEvent) => {
    e.preventDefault();
    setTestingKey(true);
    const snap = await saveSeoulApiKey(apiKeyDraft);
    setSeoul(snap);
    setTestingKey(false);
  };

  return (
    <div className="data-page container">
      <header className="d-head">
        <p className="eyebrow-dark">데이터·API 연동·검증</p>
        <h1 className="d-title">어떤 데이터로, 얼마나 맞히는지</h1>
        <p className="muted">기획안 5·6·8번의 표는 이 화면과 같은 파일에서 만들며, 서울시 Open API 키를 넣으면 실시간 데이터가 바로 붙습니다.</p>
      </header>

      {/* 서울시 열린데이터광장 실시간 Open API 연동 카드 */}
      <section className="card card-alt dp-sec">
        <div className="dp-live-head">
          <div>
            <h2 className="card-title">
              서울시 열린데이터광장 실시간 Open API 연동{' '}
              <KindTag kind={seoul?.connected ? 'measured' : 'sample'} />
            </h2>
            <p className="caption">
              인증키 발급(무료): <a href="https://data.seoul.go.kr" target="_blank" rel="noreferrer">data.seoul.go.kr</a> ·
              연동 대상: 실시간 도시데이터(OA-21285), 문화행사(OA-15486), 따릉이 대여소(OA-15493)
            </p>
          </div>
          {seoul?.connected && seoul.fetchedAt && <span className="caption mono">최근 갱신: {seoul.fetchedAt}</span>}
        </div>

        <form className="dp-key-form" onSubmit={submitSeoulKey}>
          <label htmlFor="seoul-api-key" className="visually-hidden">
            서울시 Open API 인증키
          </label>
          <input
            id="seoul-api-key"
            type="password"
            value={apiKeyDraft}
            onChange={(e) => setApiKeyDraft(e.target.value)}
            placeholder="서울시 열린데이터광장 인증키 입력 (또는 .env SEOUL_OPENDATA_KEY 설정)"
          />
          <button type="submit" className="btn btn-primary btn-sm" disabled={testingKey}>
            {testingKey ? '연결 확인 중…' : '실시간 연동 테스트'}
          </button>
        </form>

        {seoul?.error && <p className="dp-err">{seoul.error}</p>}

        {seoul?.connected && (
          <div className="dp-live-grid">
            {seoul.citydata && (
              <div className="dp-live-box">
                <span className="caption">실시간 도시데이터 · {seoul.citydata.areaName}</span>
                <strong>혼잡도: {seoul.citydata.congestLevel}</strong>
                <p className="caption">
                  {seoul.citydata.ppltnMin != null && seoul.citydata.ppltnMax != null
                    ? `추정 인구 ${nf.format(seoul.citydata.ppltnMin)}~${nf.format(seoul.citydata.ppltnMax)}명`
                    : seoul.citydata.congestMsg}
                  {seoul.citydata.temp ? ` · 현재 ${seoul.citydata.temp}°C` : ''}
                </p>
              </div>
            )}
            <div className="dp-live-box">
              <span className="caption">인근 따릉이 실시간 대여소 ({seoul.bikes.length}곳)</span>
              <strong>{nf.format(seoul.bikes.reduce((acc, b) => acc + b.bikesAvailable, 0))}대 즉시 대여 가능</strong>
              <p className="caption">
                {seoul.bikes.slice(0, 2).map((b) => `${b.stationName}(${b.bikesAvailable}대)`).join(' · ') || '조회된 대여소 없음'}
              </p>
            </div>
            <div className="dp-live-box">
              <span className="caption">DDP·중구 실시간 문화행사</span>
              <strong>
                {seoul.citydata?.ddpEvents?.length
                  ? `DDP ${seoul.citydata.ddpEvents.length}건 진행 중`
                  : `${seoul.events.length}건 실시간 조회`}
              </strong>
              <p className="caption">
                {seoul.citydata?.ddpEvents?.slice(0, 2).map((e) => e.title).join(' · ') ||
                  seoul.events[0]?.title ||
                  '진행 중인 인근 행사 없음'}
              </p>
            </div>
          </div>
        )}
      </section>

      <section className="card card-alt dp-sec">
        <h2 className="card-title">결합한 서울 열린데이터 {datasets.length}종</h2>
        <div className="tbl-wrap">
          <table className="tbl tbl-plain">
            <thead>
              <tr>
                <th scope="col">데이터셋</th>
                <th scope="col">ID</th>
                <th scope="col">단위</th>
                <th scope="col">쓰는 곳</th>
                <th scope="col">공공누리</th>
              </tr>
            </thead>
            <tbody>
              {datasets.map((d) => (
                <tr key={d.id}>
                  <th scope="row">
                    <a
                      href={`https://data.seoul.go.kr/dataList/${d.id}/S/1/datasetView.do`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {d.name}
                    </a>
                  </th>
                  <td className="mono">{d.id}</td>
                  <td>{d.unit}</td>
                  <td>{d.use}</td>
                  <td className="muted">
                    {d.license}{' '}
                    <a
                      href={`https://data.seoul.go.kr/dataList/${d.id}/S/1/datasetView.do`}
                      target="_blank"
                      rel="noreferrer"
                      className="caption"
                    >
                      원문 확인 ›
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="caption">결합 열쇠: 행정동 코드(8자리)와 250m 격자. 공공누리 유형은 원문을 열어 확인한 뒤 채웁니다.</p>
      </section>

      <div className="dp-grid">
        <section className="card card-alt dp-sec">
          <h2 className="card-title">
            실시간 도시데이터 상시 수집 {isSample && <KindTag kind="sample" />}
          </h2>
          <dl className="dp-dl">
            <div>
              <dt>수집 기간</dt>
              <dd>
                {mdhm(collectionFile.startedAt)} ~ {mdhm(collectionFile.lastAt)}
              </dd>
            </div>
            <div>
              <dt>장소 · 간격</dt>
              <dd>
                {collectionFile.places}곳 · {collectionFile.intervalMin}분
              </dd>
            </div>
            <div>
              <dt>쌓인 기록</dt>
              <dd className="num">{nf.format(collectionFile.records)}건</dd>
            </div>
            <div>
              <dt>빠진 구간</dt>
              <dd>
                {collectionFile.gaps.length === 0
                  ? '없음'
                  : collectionFile.gaps.map((g) => `${mdhm(g.from)}~${g.to.slice(11, 16)} (${g.reason})`).join(', ')}
              </dd>
            </div>
          </dl>
          <p className="caption">실시간 도시데이터는 과거 값을 보관하지 않아 직접 모읍니다. 대회 공지 260에 따라 출처와 수집 기간을 밝힙니다.</p>
        </section>

        <section className="card card-alt dp-sec">
          <h2 className="card-title">
            예측 정확도 (백테스트) {isSample && <KindTag kind="sample" />}
          </h2>
          <table className="tbl tbl-plain">
            <thead>
              <tr>
                <th scope="col">모델</th>
                <th scope="col">평균 오차</th>
                <th scope="col">기준 대비 오차</th>
                <th scope="col">80% 범위 적중</th>
              </tr>
            </thead>
            <tbody>
              {backtestFile.models.map((m) => (
                <tr key={m.id}>
                  <th scope="row">{m.name}</th>
                  <td className="num">{m.mae}명</td>
                  <td className="num strong">{m.id === 'baseline' ? '—' : change(m.mae)}</td>
                  <td className="num">{m.coverage80 === null ? '—' : `${Math.round(m.coverage80 * 100)}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="caption">
            {backtestFile.metric} · 지난 행사 {backtestFile.eventsEvaluated}건 · {backtestFile.period}. 개선 모델이 기준 모델보다 못하면 그 결과도 그대로
            싣습니다.
          </p>
        </section>
      </div>

      <section className="card card-alt dp-sec">
        <h2 className="card-title">한계</h2>
        <ul className="dp-limits">
          <li>생활인구는 통신 신호로 추정한 인구입니다. 실제 방문객 수나 매출이 아닙니다.</li>
          <li>추정매출은 분기 단위라 행사 하루의 효과는 재지 못합니다. 행사 효과는 생활인구로만 잽니다.</li>
          <li>날씨와 같은 날 다른 행사의 영향은 아직 예측에 넣지 않았습니다.</li>
          <li>"지나가는 사람 중 들어오는 비율"은 가정값입니다. 시범 운영과 본선 실험으로 잽니다.</li>
          {isSample && <li>지금 화면의 숫자는 화면 개발용 예시 데이터입니다. 파이프라인이 완성되면 실측으로 바뀝니다.</li>}
        </ul>
      </section>
    </div>
  );
}
