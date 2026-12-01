import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from './supabase'

export type Mode = 'fan' | 'admin' | 'scan' | 'hq'

export interface ClubLite {
  id: string
  slug: string
  name: string
  logo_path: string | null
  header_image_path: string | null
  primary_color: string
  secondary_color: string
  status: string
}

export interface Membership {
  club_id: string
  role: 'owner' | 'admin' | 'scanner'
  club: ClubLite
}

interface AuthState {
  session: Session | null
  user: User | null
  loading: boolean
  fullName: string
  memberships: Membership[]
  adminClubs: Membership[]
  isPlatformAdmin: boolean
  availableModes: Mode[]
  mode: Mode | null
  setMode: (m: Mode) => void
  pickerOpen: boolean
  openPicker: () => void
  /** Closes the "where to?" popup and remembers that it was shown for this browser session. */
  closePicker: () => void
  activeClub: Membership | null
  setActiveClubId: (id: string) => void
  refresh: () => Promise<void>
  signOut: () => Promise<void>
}

const Ctx = createContext<AuthState | null>(null)

export const MODE_HOME: Record<Mode, string> = { fan: '/', admin: '/admin', scan: '/scan', hq: '/hq' }
export const MODE_LABEL: Record<Mode, string> = { fan: 'Fan view', admin: 'Club admin', scan: 'Scan tickets', hq: 'Bandwagon HQ' }

const read = (k: string) => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
const PICKED = 'bw_picked'
export const pickerSeen = () => {
  try {
    return sessionStorage.getItem(PICKED) === '1'
  } catch {
    return false
  }
}
const write = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v)
  } catch {
    /* storage can be unavailable in some webviews */
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const [fullName, setFullName] = useState('')
  const [memberships, setMemberships] = useState<Membership[]>([])
  const [isPlatformAdmin, setIsPlatformAdmin] = useState(false)
  const [mode, setModeState] = useState<Mode | null>(read('bw_mode') as Mode | null)
  const [activeClubId, setActiveClubIdState] = useState<string | null>(read('bw_club'))

  const [pickerOpen, setPickerOpen] = useState(false)

  const user = session?.user ?? null

  const load = useCallback(async (u: User | null) => {
    if (!u) {
      setMemberships([])
      setIsPlatformAdmin(false)
      setFullName('')
      return
    }
    const [m, p, prof] = await Promise.all([
      supabase
        .from('club_members')
        .select('club_id, role, clubs(id, slug, name, logo_path, header_image_path, primary_color, secondary_color, status)')
        .eq('user_id', u.id),
      supabase.from('platform_admins').select('user_id').eq('user_id', u.id).maybeSingle(),
      supabase.from('profiles').select('full_name').eq('id', u.id).maybeSingle(),
    ])
    setMemberships(
      ((m.data as any[]) ?? [])
        .filter((r) => r.clubs)
        .map((r) => ({ club_id: r.club_id, role: r.role, club: r.clubs as ClubLite })),
    )
    setIsPlatformAdmin(!!p.data)
    setFullName(prof.data?.full_name || (u.user_metadata as any)?.full_name || '')
  }, [])

  useEffect(() => {
    supabase.auth.getSession().then(async ({ data }) => {
      setSession(data.session)
      await load(data.session?.user ?? null)
      setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s)
      // Defer the data load so it never runs inside the auth callback.
      setTimeout(() => load(s?.user ?? null), 0)
    })
    return () => sub.subscription.unsubscribe()
  }, [load])

  const adminClubs = useMemo(() => memberships.filter((m) => m.role === 'owner' || m.role === 'admin'), [memberships])

  const availableModes = useMemo<Mode[]>(() => {
    const out: Mode[] = ['fan']
    if (adminClubs.length) out.push('admin')
    if (memberships.length) out.push('scan')
    if (isPlatformAdmin) out.push('hq')
    return out
  }, [adminClubs, memberships, isPlatformAdmin])

  const activeClub = useMemo(() => {
    const pool = mode === 'scan' ? memberships : adminClubs.length ? adminClubs : memberships
    return pool.find((m) => m.club_id === activeClubId) ?? pool[0] ?? null
  }, [memberships, adminClubs, activeClubId, mode])

  const value: AuthState = {
    session,
    user,
    loading,
    fullName,
    memberships,
    adminClubs,
    isPlatformAdmin,
    availableModes,
    mode,
    setMode: (m) => {
      setModeState(m)
      write('bw_mode', m)
    },
    pickerOpen,
    openPicker: () => setPickerOpen(true),
    closePicker: () => {
      setPickerOpen(false)
      try {
        sessionStorage.setItem(PICKED, '1')
      } catch {
        /* ignore */
      }
    },
    activeClub,
    setActiveClubId: (id) => {
      setActiveClubIdState(id)
      write('bw_club', id)
    },
    refresh: () => load(user),
    signOut: async () => {
      await supabase.auth.signOut()
      setModeState(null)
      setPickerOpen(false)
      try {
        sessionStorage.removeItem(PICKED)
      } catch {
        /* ignore */
      }
      try {
        localStorage.removeItem('bw_mode')
      } catch {
        /* ignore */
      }
    },
  }

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthState {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth must be used inside AuthProvider')
  return v
}

/** Where a user lands right after signing in: Home, where the "where to?" popup appears if they have more than one view. */
export function defaultLanding(_a?: unknown): string {
  return '/'
}
