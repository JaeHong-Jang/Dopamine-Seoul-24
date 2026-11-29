// 앱 진입점: 글꼴·토큰·기본 스타일을 불러오고 라우터를 붙인다
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import './styles/tokens.css';
import './styles/base.css';
import './app/shell.css';
import { App } from './app/App';
import { initPresentMode } from './app/present';

initPresentMode();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
