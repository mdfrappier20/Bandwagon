import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AdminLayout, FanLayout, HQLayout, RequireAuth, RequireMode, ScanLayout } from './components/Shell'
import { Spinner } from './components/ui'
import { useAuth } from './lib/auth'
import { usePlatformAnalytics } from './lib/platformAnalytics'
import { ConfirmEmail, ForgotPassword, Login, ResetPassword, Signup } from './pages/auth/AuthPages'
import Home from './pages/fan/Home'
import Landing from './pages/fan/Landing'
import { Privacy, Refunds, Terms } from './pages/legal/Legal'
import ModePicker from './components/ModePicker'
import CookieConsent from './components/CookieConsent'
import { RouteSeo } from './lib/seo'
import ClubPage from './pages/fan/ClubPage'
import Fixture from './pages/fan/Fixture'
import { Checkout, CheckoutSuccess } from './pages/fan/Checkout'
import Wallet from './pages/fan/Wallet'
import Following from './pages/fan/Following'
import MyMemberships from './pages/fan/MyMemberships'
import Account from './pages/fan/Account'
import CreateClub from './pages/admin/CreateClub'
import Dashboard from './pages/admin/Dashboard'
import { GamesList, GameEdit } from './pages/admin/Games'
import Members from './pages/admin/Members'
import Customers from './pages/admin/Customers'
import Events from './pages/admin/Events'
import CompImport from './pages/admin/CompImport'
import Support from './pages/admin/Support'
import { OrdersList, OrderDetail, NewOrder } from './pages/admin/Orders'
import Settings from './pages/admin/Settings'
import HQClubs from './pages/hq/HQClubs'
import HQClubDetail from './pages/hq/HQClubDetail'
import HQSupport from './pages/hq/HQSupport'
import HQAnalytics from './pages/hq/HQAnalytics'
import { HQAdmins, HQRevenue } from './pages/hq/HQOther'

// The camera scanner is only loaded for staff.
const Scan = lazy(() => import('./pages/scan/Scan'))

/** Visitors get the sales page; signed-in people get the games and clubs feed. */
function Root() {
  const { user, loading } = useAuth()
  if (loading) return <Spinner />
  return user ? <Home /> : <Landing />
}

export default function App() {
  usePlatformAnalytics()
  return (
    <Suspense fallback={<Spinner />}>
      <ModePicker />
      <CookieConsent />
      <RouteSeo />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/choose" element={<Navigate to="/?switch=1" replace />} />
        <Route path="/auth/confirm" element={<ConfirmEmail />} />

        <Route element={<FanLayout />}>
          <Route path="/" element={<Root />} />
          <Route path="/explore" element={<Home />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/refunds" element={<Refunds />} />
          <Route path="/club/:slug" element={<ClubPage />} />
          <Route path="/fixture/:clubSlug/:id" element={<Fixture />} />
          <Route path="/checkout" element={<RequireAuth><Checkout /></RequireAuth>} />
          <Route path="/checkout/success" element={<RequireAuth><CheckoutSuccess /></RequireAuth>} />
          <Route path="/following" element={<RequireAuth><Following /></RequireAuth>} />
          <Route path="/memberships" element={<RequireAuth><MyMemberships /></RequireAuth>} />
          <Route path="/wallet" element={<RequireAuth><Wallet /></RequireAuth>} />
          <Route path="/account" element={<RequireAuth><Account /></RequireAuth>} />
          <Route path="/create-club" element={<RequireAuth><CreateClub /></RequireAuth>} />
        </Route>

        <Route path="/admin" element={<RequireMode mode="admin"><AdminLayout /></RequireMode>}>
          <Route index element={<Dashboard />} />
          <Route path="games" element={<GamesList />} />
          <Route path="games/:id" element={<GameEdit />} />
          <Route path="orders" element={<OrdersList />} />
          <Route path="orders/new" element={<NewOrder />} />
          <Route path="orders/comp-import" element={<CompImport />} />
          <Route path="orders/:id" element={<OrderDetail />} />
          <Route path="events" element={<Events />} />
          <Route path="members" element={<Members />} />
          <Route path="customers" element={<Customers />} />
          <Route path="support" element={<Support />} />
          <Route path="settings" element={<Settings />} />
        </Route>

        <Route path="/scan" element={<RequireMode mode="scan"><ScanLayout /></RequireMode>}>
          <Route index element={<Scan />} />
        </Route>

        <Route path="/hq" element={<RequireMode mode="hq"><HQLayout /></RequireMode>}>
          <Route index element={<HQClubs />} />
          <Route path="clubs/:id" element={<HQClubDetail />} />
          <Route path="admins" element={<HQAdmins />} />
          <Route path="revenue" element={<HQRevenue />} />
          <Route path="support" element={<HQSupport />} />
          <Route path="analytics" element={<HQAnalytics />} />
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
