// 발표 모드: 주소에 ?present=1을 붙이면 켜지고 ?present=0이면 꺼진다. 탭을 닫기 전까지 유지
const KEY = 'present-mode';

export function initPresentMode() {
  const q = new URLSearchParams(window.location.search).get('present');
  try {
    if (q === '1') sessionStorage.setItem(KEY, '1');
    if (q === '0') sessionStorage.removeItem(KEY);
  } catch {
    // 저장소를 못 쓰는 환경에서는 주소 값만 따른다
  }
  if (isPresent()) document.documentElement.classList.add('present');
}

export function isPresent() {
  try {
    return sessionStorage.getItem(KEY) === '1' || new URLSearchParams(window.location.search).get('present') === '1';
  } catch {
    return new URLSearchParams(window.location.search).get('present') === '1';
  }
}
