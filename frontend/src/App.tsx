import { lazy } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'

import AuthProvider from './components/AuthProvider'
import HomeRedirect from './components/HomeRedirect'
import RequireAi from './components/RequireAi'
import RequireAuth from './components/RequireAuth'
import SessionGate from './components/SessionGate'
import LoginPage from './pages/LoginPage'
import { ForgotPasswordPage, ResetPasswordPage } from './pages/PasswordRecovery'
import { ROUTES } from './routes'

const AccountPage = lazy(() => import('./pages/AccountPage'))
const AllocationPage = lazy(() => import('./pages/AllocationPage'))
const AssistantPage = lazy(() => import('./pages/AssistantPage'))
const CashPage = lazy(() => import('./pages/CashPage'))
const CataloguePage = lazy(() => import('./pages/CataloguePage'))
const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const HoldingsPage = lazy(() => import('./pages/HoldingsPage'))
const IncomePage = lazy(() => import('./pages/IncomePage'))
const PriceAlertsPage = lazy(() => import('./pages/PriceAlertsPage'))
const ReportsPage = lazy(() => import('./pages/ReportsPage'))
const ResearchDocumentPage = lazy(() => import('./pages/ResearchDocumentPage'))
const ResearchPage = lazy(() => import('./pages/ResearchPage'))
const SecurityPage = lazy(() => import('./pages/SecurityPage'))
const StatementPage = lazy(() => import('./pages/StatementPage'))
const TradesPage = lazy(() => import('./pages/TradesPage'))
const WatchlistPage = lazy(() => import('./pages/WatchlistPage'))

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
              <Route path={ROUTES.reports} element={<ReportsPage />} />
              <Route path={ROUTES.holdings} element={<HoldingsPage />} />
              <Route path={ROUTES.watchlist} element={<WatchlistPage />} />
              <Route path={ROUTES.priceAlerts} element={<PriceAlertsPage />} />
              <Route path={ROUTES.allocation} element={<AllocationPage />} />
              <Route path={ROUTES.cash} element={<CashPage />} />
              <Route path={ROUTES.income} element={<IncomePage />} />
              <Route path={ROUTES.trades} element={<TradesPage />} />
              <Route path={ROUTES.catalogue} element={<CataloguePage />} />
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
