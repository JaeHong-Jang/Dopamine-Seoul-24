// 없는 주소
import { Link } from 'react-router';

export function NotFound() {
  return (
    <section className="container" style={{ padding: '120px 0', textAlign: 'center' }}>
      <h1 style={{ fontSize: 'var(--fs-title)' }}>찾는 화면이 없어요</h1>
      <p className="muted" style={{ marginTop: 12 }}>
        <Link to="/">소개로 돌아가기</Link>
      </p>
    </section>
  );
}
