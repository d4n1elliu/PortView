import { lazy, Suspense } from 'react'
import { BrowserRouter, Outlet, Route, Routes } from 'react-router'

import AuthProvider from './components/AuthProvider'
import HomeRedirect from './components/HomeRedirect'
import RequireAi from './components/RequireAi'
import RequireAuth from './components/RequireAuth'
import SessionGate from './components/SessionGate'
import Button from './components/ui/Button'
import ErrorBoundary from './components/ui/ErrorBoundary'
import { APP_NAME } from './config'
import { HEADER_LINK } from './lib/styles'
import LoginPage from './pages/LoginPage'
import { ForgotPasswordPage, ResetPasswordPage } from './pages/PasswordRecovery'
import { HOME, LEGAL_PAGES, ROUTES } from './routes'

const AccountPage = lazy(() => import('./pages/AccountPage'))
const AllocationPage = lazy(() => import('./pages/AllocationPage'))
const AssistantStatusPage = lazy(() => import('./pages/AssistantStatusPage'))
const CashPage = lazy(() => import('./pages/CashPage'))
const CataloguePage = lazy(() => import('./pages/CataloguePage'))
const CreateAccountPage = lazy(() => import('./pages/CreateAccountPage'))
const DemoPage = lazy(() => import('./pages/DemoPage'))
const DashboardPage = lazy(() => import('./pages/DashboardPage'))
const DataQualityPage = lazy(() => import('./pages/DataQualityPage'))
const GettingStartedPage = lazy(() => import('./pages/GettingStartedPage'))
const HealthAlertsPage = lazy(() => import('./pages/HealthAlertsPage'))
const HoldingsPage = lazy(() => import('./pages/HoldingsPage'))
const IncomePage = lazy(() => import('./pages/IncomePage'))
const LandingPage = lazy(() => import('./pages/LandingPage'))
const LegalPage = lazy(() => import('./pages/LegalPage'))
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'))
const NotificationPreferencesPage = lazy(() => import('./pages/NotificationPreferencesPage'))
const PriceAlertsPage = lazy(() => import('./pages/PriceAlertsPage'))
const ReportsPage = lazy(() => import('./pages/ReportsPage'))
const ResearchDocumentPage = lazy(() => import('./pages/ResearchDocumentPage'))
const ResearchPage = lazy(() => import('./pages/ResearchPage'))
const SecurityPage = lazy(() => import('./pages/SecurityPage'))
const StatementPage = lazy(() => import('./pages/StatementPage'))
const TradesPage = lazy(() => import('./pages/TradesPage'))
const WatchlistPage = lazy(() => import('./pages/WatchlistPage'))

function SessionRoutes() {
  return (
    <AuthProvider>
      <Outlet />
    </AuthProvider>
  )
}

function PublicPage() {
  return (
    <Suspense
      fallback={
        <main className="p-6">
          <p role="status">Loading page…</p>
        </main>
      }
    >
      <Outlet />
    </Suspense>
  )
}

function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<PublicPage />}>
          {LEGAL_PAGES.map(({ path }) => (
            <Route key={path} path={path} element={<LegalPage path={path} />} />
          ))}
          <Route path={ROUTES.demo} element={<DemoPage />} />
        </Route>
        <Route element={<SessionRoutes />}>
          <Route element={<PublicPage />}>
            <Route
              path={ROUTES.landing}
              element={
                <HomeRedirect>
                  <LandingPage />
                </HomeRedirect>
              }
            />
          </Route>
          <Route element={<SessionGate />}>
            <Route path={ROUTES.login} element={<LoginPage />} />
            <Route element={<PublicPage />}>
              <Route path={ROUTES.createAccount} element={<CreateAccountPage />} />
            </Route>
            <Route path={ROUTES.forgotPassword} element={<ForgotPasswordPage />} />
            <Route path={ROUTES.resetPassword} element={<ResetPasswordPage />} />
            <Route element={<RequireAuth />}>
              <Route path={ROUTES.dashboard} element={<DashboardPage />} />
              <Route path={ROUTES.gettingStarted} element={<GettingStartedPage />} />
              <Route path={ROUTES.dataQuality} element={<DataQualityPage />} />
              <Route path={ROUTES.statement} element={<StatementPage />} />
              <Route path={ROUTES.reports} element={<ReportsPage />} />
              <Route path={ROUTES.holdings} element={<HoldingsPage />} />
              <Route path={ROUTES.watchlist} element={<WatchlistPage />} />
              <Route path={ROUTES.healthAlerts} element={<HealthAlertsPage />} />
              <Route path={ROUTES.notifications} element={<NotificationsPage />} />
              <Route
                path={ROUTES.notificationPreferences}
                element={<NotificationPreferencesPage />}
              />
              <Route path={ROUTES.priceAlerts} element={<PriceAlertsPage />} />
              <Route path={ROUTES.allocation} element={<AllocationPage />} />
              <Route path={ROUTES.cash} element={<CashPage />} />
              <Route path={ROUTES.income} element={<IncomePage />} />
              <Route path={ROUTES.trades} element={<TradesPage />} />
              <Route path={ROUTES.catalogue} element={<CataloguePage />} />
              <Route path={ROUTES.security} element={<SecurityPage />} />
              <Route path={ROUTES.account} element={<AccountPage />} />
              <Route element={<RequireAi />}>
                <Route path={ROUTES.assistant} element={<AssistantStatusPage />} />
                <Route path={ROUTES.research} element={<ResearchPage />} />
                <Route path={ROUTES.researchDocument} element={<ResearchDocumentPage />} />
              </Route>
            </Route>
            <Route path="*" element={<HomeRedirect />} />
          </Route>
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

function AppFailure() {
  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-4 text-slate-900">
      <section className="w-full max-w-md space-y-4 rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex items-center gap-2 font-semibold">
          <img src="/favicon.svg" alt="" className="size-7" />
          {APP_NAME}
        </div>
        <div role="alert">
          <h1 className="text-xl font-semibold">This page couldn’t open</h1>
          <p className="mt-1 text-sm text-slate-600">
            Reload the page to try again, or return to your dashboard.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Button onClick={() => window.location.reload()}>Reload page</Button>
          <a href={HOME} className={HEADER_LINK}>
            Go to dashboard
          </a>
        </div>
      </section>
    </main>
  )
}

export default function App() {
  return (
    <ErrorBoundary fallback={<AppFailure />}>
      <AppRouter />
    </ErrorBoundary>
  )
}
