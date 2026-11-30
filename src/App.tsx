import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AdminLayout, FanLayout, HQLayout, RequireAuth, RequireMode, ScanLayout } from './components/Shell'
import { Spinner } from './components/ui'
import { Choose, ConfirmEmail, ForgotPassword, Login, ResetPassword, Signup } from './pages/auth/AuthPages'
import Home from './pages/fan/Home'
import ClubPage from './pages/fan/ClubPage'
import Fixture from './pages/fan/Fixture'
import { Checkout, CheckoutSuccess } from './pages/fan/Checkout'
import Wallet from './pages/fan/Wallet'
import Account from './pages/fan/Account'
import CreateClub from './pages/admin/CreateClub'
import Dashboard from './pages/admin/Dashboard'
import { GamesList, GameEdit } from './pages/admin/Games'
import { OrdersList, OrderDetail, NewOrder } from './pages/admin/Orders'
import Settings from './pages/admin/Settings'
import HQClubs from './pages/hq/HQClubs'
import HQClubDetail from './pages/hq/HQClubDetail'
import { HQAdmins, HQRevenue } from './pages/hq/HQOther'

// The camera scanner is only loaded for staff.
const Scan = lazy(() => import('./pages/scan/Scan'))

export default function App() {
  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/choose" element={<Choose />} />
        <Route path="/auth/confirm" element={<ConfirmEmail />} />

        <Route element={<FanLayout />}>
          <Route path="/" element={<Home />} />
          <Route path="/club/:slug" element={<ClubPage />} />
          <Route path="/fixture/:clubSlug/:id" element={<Fixture />} />
          <Route path="/checkout" element={<RequireAuth><Checkout /></RequireAuth>} />
          <Route path="/checkout/success" element={<RequireAuth><CheckoutSuccess /></RequireAuth>} />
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
          <Route path="orders/:id" element={<OrderDetail />} />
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
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
