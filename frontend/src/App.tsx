import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'

import AuthProvider from './components/AuthProvider'
import HomeRedirect from './components/HomeRedirect'
import PageLayout from './components/PageLayout'
import RequireAi from './components/RequireAi'
import RequireAuth from './components/RequireAuth'
import SessionGate from './components/SessionGate'
import AccountPage from './pages/AccountPage'
import AllocationPage from './pages/AllocationPage'
import AssistantPage from './pages/AssistantPage'
import CashPage from './pages/CashPage'
import DashboardPage from './pages/DashboardPage'
import IncomePage from './pages/IncomePage'
import HoldingsPage from './pages/HoldingsPage'
import LoginPage from './pages/LoginPage'
import { ForgotPasswordPage, ResetPasswordPage } from './pages/PasswordRecovery'
import PriceAlertsPage from './pages/PriceAlertsPage'
import ResearchDocumentPage from './pages/ResearchDocumentPage'
import ResearchPage from './pages/ResearchPage'
import SecurityPage from './pages/SecurityPage'
import StatementPage from './pages/StatementPage'
import TradesPage from './pages/TradesPage'
import WatchlistPage from './pages/WatchlistPage'
import { ROUTES } from './routes'

const ReportsPage = lazy(() => import('./pages/ReportsPage'))
const CataloguePage = lazy(() => import('./pages/CataloguePage'))

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <SessionGate>
          <Routes>
            <Route path={ROUTES.login} element={<LoginPage />} />
            <Route path={ROUTES.forgotPassword} element={<ForgotPasswordPage />} />
            <Route path={ROUTES.resetPassword} element={<ResetPasswordPage />} />
            <Route element={<RequireAuth />}>
              <Route path={ROUTES.dashboard} element={<DashboardPage />} />
              <Route path={ROUTES.statement} element={<StatementPage />} />
              <Route
                path={ROUTES.reports}
                element={
                  <Suspense
                    fallback={
                      <PageLayout title="Portfolio reports">
                        <p role="status">Loading reports…</p>
                      </PageLayout>
                    }
                  >
                    <ReportsPage />
                  </Suspense>
                }
              />
              <Route path={ROUTES.holdings} element={<HoldingsPage />} />
              <Route path={ROUTES.watchlist} element={<WatchlistPage />} />
              <Route path={ROUTES.priceAlerts} element={<PriceAlertsPage />} />
              <Route path={ROUTES.allocation} element={<AllocationPage />} />
              <Route path={ROUTES.cash} element={<CashPage />} />
              <Route path={ROUTES.income} element={<IncomePage />} />
              <Route path={ROUTES.trades} element={<TradesPage />} />
              <Route
                path={ROUTES.catalogue}
                element={
                  <Suspense
                    fallback={
                      <PageLayout title="Security catalogue">
                        <p role="status">Loading catalogue…</p>
                      </PageLayout>
                    }
                  >
                    <CataloguePage />
                  </Suspense>
                }
              />
              <Route path={ROUTES.security} element={<SecurityPage />} />
              <Route path={ROUTES.account} element={<AccountPage />} />
              <Route element={<RequireAi />}>
                <Route path={ROUTES.assistant} element={<AssistantPage />} />
                <Route path={ROUTES.research} element={<ResearchPage />} />
                <Route path={ROUTES.researchDocument} element={<ResearchDocumentPage />} />
              </Route>
            </Route>
            <Route path="*" element={<HomeRedirect />} />
          </Routes>
        </SessionGate>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
