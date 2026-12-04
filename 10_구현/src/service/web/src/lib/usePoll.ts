// 일정 간격으로 값을 다시 불러오는 훅 (휴대폰 ↔ 상인 화면 연동용 폴링)
import { useEffect, useState } from 'react';

export function usePoll<T>(load: () => Promise<T>, ms = 3000, deps: unknown[] = []): [T | null, string | null, () => void] {
  const [value, setValue] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    // 한 번 부르고 결과·오류를 반영
    const run = () =>
      load().then(
        (v) => alive && (setValue(v), setError(null)),
        (e: Error) => alive && setError(e.message),
      );
    run();
    const id = window.setInterval(run, ms);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms, tick, ...deps]);
  return [value, error, () => setTick((t) => t + 1)];
}
