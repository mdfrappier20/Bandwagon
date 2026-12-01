import { useEffect } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { MODE_HOME, MODE_LABEL, pickerSeen, useAuth, type Mode } from '../lib/auth'
import { Modal } from './ui'

/** The "where to?" popup shown after sign-in to anyone with more than one view. */
export default function ModePicker() {
  const { user, loading, availableModes, adminClubs, memberships, fullName, pickerOpen, openPicker, closePicker, setMode } = useAuth()
  const loc = useLocation()
  const nav = useNavigate()

  // Open on arrival at Home, once per browser session. Deep links (a bookmark to /admin, a ticket link) are left alone.
  const forced = new URLSearchParams(loc.search).get('switch') === '1'
  useEffect(() => {
    if (loading || !user || availableModes.length < 2 || loc.pathname !== '/') return
    if (forced || !pickerSeen()) openPicker()
  }, [loading, user, availableModes.length, loc.pathname, forced, openPicker])

  if (!user || availableModes.length < 2) return null

  const clubNames = (list: { club: { name: string } }[]) => (list.length === 1 ? list[0].club.name : `${list.length} clubs`)
  const blurb: Record<Mode, string> = {
    fan: 'Browse games and see your tickets',
    scan: memberships.length ? `Check fans in at the gate · ${clubNames(memberships)}` : 'Check fans in at the gate',
    admin: adminClubs.length ? `Games, orders and settings · ${clubNames(adminClubs)}` : 'Games, orders and settings',
    hq: 'Platform admin: clubs, fees and revenue',
  }
  const order: Mode[] = ['fan', 'scan', 'admin', 'hq']
  const first = fullName.split(' ')[0]

  function pick(m: Mode) {
    setMode(m)
    closePicker()
    nav(MODE_HOME[m], { replace: true })
  }

  return (
    <Modal open={pickerOpen} onClose={closePicker} title={first ? `Welcome back, ${first}` : 'Welcome back'}>
      <p className="-mt-2 mb-3 text-sm text-slate-500">Where would you like to go?</p>
      <div className="space-y-2">
        {order
          .filter((m) => availableModes.includes(m))
          .map((m) => (
            <button
              key={m}
              onClick={() => pick(m)}
              className="flex min-h-[64px] w-full flex-col items-start justify-center rounded-xl border border-slate-200 bg-white px-4 py-2 text-left hover:border-brand hover:bg-slate-50"
            >
              <span className="text-base font-bold">{MODE_LABEL[m]}</span>
              <span className="text-sm text-slate-500">{blurb[m]}</span>
            </button>
          ))}
      </div>
      <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
        <Link to="/account" onClick={closePicker} className="min-h-[44px] content-center text-sm font-semibold text-brand">
          Account settings
        </Link>
        <LogOut onDone={closePicker} />
      </div>
    </Modal>
  )
}

function LogOut({ onDone }: { onDone: () => void }) {
  const { signOut } = useAuth()
  const nav = useNavigate()
  return (
    <button
      className="min-h-[44px] text-sm font-semibold text-red-600"
      onClick={async () => {
        await signOut()
        onDone()
        nav('/', { replace: true })
      }}
    >
      Log out
    </button>
  )
}
