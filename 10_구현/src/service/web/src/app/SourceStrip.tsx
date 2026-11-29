// 슬림 1줄 하단 출처 바 (조례영향·CAP2ALL 스타일): 필수 출처 표시 유지, 상세 6종 ID는 /data와 A4 리포트에 집중
import { Link } from 'react-router';
import { isSample } from '../data';
import { SERVICE_NAME } from './brand';

export function SourceStrip() {
  return (
    <footer className="source-strip" aria-label="데이터 출처 및 안내">
      <div className="ss-inner">
        <span>
          <strong>{SERVICE_NAME}</strong> · 2026 서울 야간경제 활성화 해커톤 시제품 · 출처: 서울 열린데이터광장
        </span>
        <span className="ss-right">
          {isSample ? '예시 데이터 · ' : ''}
          <Link to="/data">데이터·공공누리 상세 보기 ›</Link>
        </span>
      </div>
    </footer>
  );
}
