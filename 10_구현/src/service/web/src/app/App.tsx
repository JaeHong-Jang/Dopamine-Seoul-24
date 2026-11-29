// 라우터와 통합 워크스페이스 셸
import { Route, Routes, useLocation } from 'react-router';
import { Suspense, lazy, useEffect } from 'react';
import { WorkspaceShell } from './WorkspaceShell';
import { IntroPage } from '../features/intro/IntroPage';
import { MerchantPage } from '../features/merchant/MerchantPage';
import { ReportPage } from '../features/report/ReportPage';
import { DataPage } from '../features/data/DataPage';
import { NotFound } from './NotFound';

const DashboardPage = lazy(() => import('../features/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const DistrictPage = lazy(() => import('../features/district/DistrictPage').then((m) => ({ default: m.DistrictPage })));

export function App() {
  const { pathname, search } = useLocation();

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname, search]);

  return (
    <WorkspaceShell>
      <Routes>
        <Route
          path="/"
          element={
            <Suspense fallback={<p className="container" style={{ padding: 48 }}>야간경제 대시보드를 불러오는 중…</p>}>
              <DashboardPage />
            </Suspense>
          }
        />
        <Route path="/intro" element={<IntroPage />} />
        <Route path="/m/*" element={<MerchantPage />} />
        <Route
          path="/gu/*"
          element={
            <Suspense fallback={<p className="container" style={{ padding: 48 }}>지도를 불러오는 중…</p>}>
              <DistrictPage />
            </Suspense>
          }
        />
        <Route path="/r/:eventId" element={<ReportPage />} />
        <Route path="/data" element={<DataPage />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </WorkspaceShell>
  );
}
