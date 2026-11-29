// 예시 데이터로 돌 때는 화면 맨 위에 항상 알린다 (실측으로 바뀌면 사라짐)
import { isSample } from '../data';

export function SampleBanner() {
  if (!isSample) return null;
  return (
    <div className="sample-banner" role="note">
      예시 데이터로 동작하는 시제품입니다. 화면의 숫자는 실제 측정값이 아닙니다.
    </div>
  );
}
