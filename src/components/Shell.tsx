import { useState, type ReactNode } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { MODE_HOME, MODE_LABEL, useAuth, type Mode } from '../lib/auth'
import { brandVars } from '../lib/brand'
import { openCookieSettings } from '../lib/consent'
import { Crest, Spinner } from './ui'

/* ---------- Route guards ---------- */

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth()
  const loc = useLocation()
  if (loading) return <Spinner label="Loading…" />
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />
  return <>{children}</>
}

export function RequireMode({ mode, children }: { mode: Exclude<Mode, 'fan'>; children: ReactNode }) {
  const { user, loading, availableModes, setMode } = useAuth()
  const loc = useLocation()
  if (loading) return <Spinner label="Loading…" />
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname)}`} replace />
  if (!availableModes.includes(mode)) return <Navigate to="/" replace />
  // Remember the area the person is working in, so the next login opens it directly.
  if (typeof window !== 'undefined') setTimeout(() => setMode(mode), 0)
  return <>{children}</>
}

/* ---------- Account menu with the area switcher ---------- */

export function AccountMenu({ dark = true }: { dark?: boolean }) {
  const { user, fullName, availableModes, setMode, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const nav = useNavigate()
  const { pathname } = useLocation()
  // The area being shown comes from the page itself, not from what was remembered last time.
  const mode: Mode = pathname.startsWith('/admin') ? 'admin' : pathname.startsWith('/scan') ? 'scan' : pathname.startsWith('/hq') ? 'hq' : 'fan'
  if (!user) {
    return (
      <Link to="/login" className="btn-accent min-h-[40px] px-3">
        Sign in
      </Link>
    )
  }
  const initial = (fullName || user.email || '?')[0].toUpperCase()
  return (
    <div className="relative">
      <button
        aria-label="Account menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold ${dark ? 'bg-white/20 text-white' : 'bg-brand text-onbrand'}`}
      >
        {initial}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-50 mt-2 w-60 rounded-xl border border-slate-200 bg-white p-2 text-ink shadow-lg">
            <p className="truncate px-3 py-2 text-xs text-slate-500">{user.email}</p>
            {availableModes.length > 1 && (
              <div className="border-b border-slate-100 pb-1">
                <p className="px-3 pt-1 text-xs font-semibold uppercase text-slate-400">Switch to</p>
                {availableModes
                  .filter((m) => m !== mode)
                  .map((m) => (
                    <button
                      key={m}
                      className="block min-h-[44px] w-full rounded-lg px-3 text-left text-sm font-medium hover:bg-slate-50"
                      onClick={() => {
                        setMode(m)
                        setOpen(false)
                        nav(MODE_HOME[m])
                      }}
                    >
                      {MODE_LABEL[m]}
                    </button>
                  ))}
              </div>
            )}
            <Link to="/memberships" onClick={() => setOpen(false)} className="block min-h-[44px] rounded-lg px-3 py-3 text-sm font-medium hover:bg-slate-50">
              My memberships
            </Link>
            <Link to="/account" onClick={() => setOpen(false)} className="block min-h-[44px] rounded-lg px-3 py-3 text-sm font-medium hover:bg-slate-50">
              Account
            </Link>
            <button
              className="block min-h-[44px] w-full rounded-lg px-3 text-left text-sm font-medium text-red-600 hover:bg-red-50"
              onClick={async () => {
                await signOut()
                nav('/')
              }}
            >
              Sign out
            </button>
          </div>
        </>
      )}
    </div>
  )
}

function Brand({ to = '/' }: { to?: string }) {
  return (
    <Link to={to} className="flex items-center gap-2">
      <img src="/logo-mark-white.png" alt="" className="h-8 w-8" />
      <span className="text-lg font-extrabold tracking-tight">Bandwagon</span>
    </Link>
  )
}

/* ---------- Fan layout ---------- */

export function FanLayout() {
  const { user, loading } = useAuth()
  const { pathname } = useLocation()
  // Visitors on the sales page get a simpler header and no app tab bar.
  const sales = !loading && !user && pathname === '/'
  const link = ({ isActive }: { isActive: boolean }) =>
    `rounded-lg px-3 py-2 text-sm font-semibold ${isActive ? 'bg-white/20' : 'hover:bg-white/10'}`
  const tab = ({ isActive }: { isActive: boolean }) =>
    `flex min-h-[56px] flex-1 flex-col items-center justify-center text-xs font-semibold ${isActive ? 'text-brand' : 'text-slate-500'}`
  return (
    <div className={`flex min-h-screen flex-col ${sales ? '' : 'pb-16 sm:pb-0'}`}>
      <header className="safe-top bg-[#0C336A] text-white">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <Brand />
          <nav className="hidden items-center gap-1 sm:flex">
            {sales ? (
              <>
                <NavLink to="/explore" className={link}>Browse events</NavLink>
                <NavLink to="/signup?next=/create-club" className={link}>For clubs</NavLink>
              </>
            ) : (
              <>
                <NavLink to="/" end className={link}>Home</NavLink>
                {user && <NavLink to="/following" className={link}>Following</NavLink>}
                <NavLink to="/wallet" className={link}>My tickets</NavLink>
                {user && <NavLink to="/memberships" className={link}>Memberships</NavLink>}
              </>
            )}
          </nav>
          <AccountMenu />
        </div>
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="border-t border-slate-200 bg-white px-4 py-5 text-xs text-slate-500">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-1">
          <span>© {new Date().getFullYear()} Bandwagon Tickets</span>
          <div className="flex w-full items-center gap-x-4 pb-5 sm:w-auto sm:pb-0">
            <Link to="/terms" className="underline">Terms</Link>
            <Link to="/privacy" className="underline">Privacy</Link>
            <Link to="/refunds" className="underline">Refunds</Link>
            <button type="button" className="underline" onClick={openCookieSettings}>Cookie settings</button>
          </div>
        </div>
      </footer>
      {!sales && (
        <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 flex border-t border-slate-200 bg-white sm:hidden" aria-label="Main">
          <NavLink to="/" end className={tab}>Home</NavLink>
          {user && <NavLink to="/following" className={tab}>Following</NavLink>}
          <NavLink to="/wallet" className={tab}>Tickets</NavLink>
          <NavLink to={user ? '/account' : '/login'} className={tab}>Account</NavLink>
        </nav>
      )}
    </div>
  )
}

/* ---------- Club admin layout (branded) ---------- */

export function AdminLayout() {
  const { activeClub, adminClubs, setActiveClubId } = useAuth()
  const club = activeClub?.club
  const link = ({ isActive }: { isActive: boolean }) =>
    `whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold ${isActive ? 'bg-brand text-onbrand' : 'text-slate-600 hover:bg-slate-100'}`
  return (
    <div style={brandVars(club?.primary_color, club?.secondary_color)} className="min-h-screen">
      <header className="safe-top bg-brand text-onbrand">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4">
          <Link to="/admin" className="flex min-w-0 items-center gap-2">
            {club ? <Crest path={club.logo_path} name={club.name} size={34} /> : <img src="/logo-mark-white.png" alt="" className="h-8 w-8" />}
            <span className="truncate font-extrabold">{club?.name ?? 'Club admin'}</span>
          </Link>
          {adminClubs.length > 1 && (
            <select
              aria-label="Switch club"
              className="max-w-[7rem] shrink rounded-lg bg-white/20 px-2 py-2 text-sm text-inherit"
              value={club?.id}
              onChange={(e) => setActiveClubId(e.target.value)}
            >
              {adminClubs.map((m) => (
                <option key={m.club_id} value={m.club_id} className="text-black">
                  {m.club.name}
                </option>
              ))}
            </select>
          )}
          <div className="ml-auto flex shrink-0 items-center gap-2">
            {/* Always visible: the fast route to the scanner */}
            <Link to="/scan" className="btn-accent min-h-[40px] px-3">
              Scan tickets
            </Link>
            <AccountMenu />
          </div>
        </div>
      </header>
      <nav className="sticky top-0 z-20 overflow-x-auto border-b border-slate-200 bg-white" aria-label="Admin">
        <div className="mx-auto flex max-w-5xl gap-1 px-3 py-2">
          <NavLink to="/admin" end className={link}>Dashboard</NavLink>
          <NavLink to="/admin/games" className={link}>Games</NavLink>
          <NavLink to="/admin/events" className={link}>Events</NavLink>
          <NavLink to="/admin/orders" className={link}>Orders</NavLink>
          <NavLink to="/admin/members" className={link}>Members</NavLink>
          <NavLink to="/admin/customers" className={link}>Customers</NavLink>
          <NavLink to="/admin/settings" className={link}>Settings</NavLink>
          <NavLink to="/admin/support" className={link}>Support</NavLink>
        </div>
      </nav>
      <main>
        <Outlet />
      </main>
    </div>
  )
}

/* ---------- Scanner layout ---------- */

export function ScanLayout() {
  const { activeClub, adminClubs } = useAuth()
  const club = activeClub?.club
  return (
    <div style={brandVars(club?.primary_color, club?.secondary_color)} className="flex min-h-screen flex-col bg-slate-900 text-white">
      <header className="safe-top bg-brand text-onbrand">
        <div className="flex h-14 items-center gap-3 px-4">
          {adminClubs.length > 0 ? (
            <Link to="/admin" className="btn-outline min-h-[40px] px-3 text-ink">← Admin</Link>
          ) : (
            <img src="/logo-mark-white.png" alt="" className="h-8 w-8" />
          )}
          <span className="truncate font-extrabold">{club?.name ?? 'Scanner'}</span>
          <div className="ml-auto"><AccountMenu /></div>
        </div>
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  )
}

/* ---------- HQ layout ---------- */

export function HQLayout() {
  const link = ({ isActive }: { isActive: boolean }) =>
    `whitespace-nowrap rounded-lg px-3 py-2 text-sm font-semibold ${isActive ? 'bg-white/20' : 'hover:bg-white/10'}`
  return (
    <div className="min-h-screen">
      <header className="safe-top bg-[#0C336A] text-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <Brand to="/hq" />
          <span className="badge ml-2 bg-white/20 text-white">HQ</span>
          <div className="ml-auto"><AccountMenu /></div>
        </div>
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 pb-2" aria-label="HQ">
          <NavLink to="/hq" end className={link}>Clubs</NavLink>
          <NavLink to="/hq/admins" className={link}>Admins</NavLink>
          <NavLink to="/hq/revenue" className={link}>Revenue</NavLink>
          <NavLink to="/hq/support" className={link}>Support</NavLink>
          <NavLink to="/hq/analytics" className={link}>Analytics</NavLink>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl">
        <Outlet />
      </main>
    </div>
  )
}
