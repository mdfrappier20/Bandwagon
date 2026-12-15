import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { setConsent, syncConsentWithAccount, useConsent } from '../lib/consent'
import { Modal } from './ui'

// Staff tools (scanner, club admin, platform admin) load no analytics, so they never show the banner.
const QUIET = /^\/(scan|admin|hq)(\/|$)/

export default function CookieConsent() {
  const consent = useConsent()
  const { user } = useAuth()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [analytics, setAnalytics] = useState(false)
  const [marketing, setMarketing] = useState(false)

  // Signed-in visitors are recognised on every device.
  useEffect(() => {
    if (user) void syncConsentWithAccount()
  }, [user?.id])

  // The footer's "Cookie settings" link opens this panel.
  useEffect(() => {
    const show = () => {
      setAnalytics(consent.analytics)
      setMarketing(consent.marketing)
      setOpen(true)
    }
    window.addEventListener('bw:cookie-settings', show)
    return () => window.removeEventListener('bw:cookie-settings', show)
  }, [consent.analytics, consent.marketing])

  const save = (a: boolean, m: boolean) => {
    setConsent(a, m, consent.decided ? 'settings' : 'banner')
    setOpen(false)
  }

  const showBanner = !consent.decided && !QUIET.test(pathname)

  return (
    <>
      {showBanner && (
        <div role="region" aria-label="Cookie consent" className="safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white shadow-[0_-8px_30px_rgba(0,0,0,0.12)]">
          <div className="mx-auto flex max-w-5xl flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-6">
            <div className="text-sm text-slate-700">
              <p className="font-bold text-ink">Your privacy choices</p>
              <p className="mt-1">
                We use essential storage to keep you signed in and your basket working. With your permission, we also use Google Analytics and Firebase so Bandwagon can understand how the site is used and clubs can see visits and ticket sales on their pages, and advertising pixels (such as Google, Meta, TikTok, Snapchat and OpenAI) so clubs can measure their ads. We don't sell your data.{' '}
                <Link to="/privacy" className="font-semibold text-brand underline">Privacy policy</Link>
              </p>
            </div>
            <div className="grid shrink-0 grid-cols-2 gap-2 sm:w-72">
              <button className="btn-primary min-h-[44px]" onClick={() => save(false, false)}>Reject all</button>
              <button className="btn-primary min-h-[44px]" onClick={() => save(true, true)}>Accept all</button>
              <button className="btn-outline col-span-2 min-h-[44px]" onClick={() => { setAnalytics(false); setMarketing(false); setOpen(true) }}>Choose</button>
            </div>
          </div>
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Cookie settings">
        <div className="space-y-4 text-sm">
          <p className="text-slate-600">Choose what we may store on your device. You can change this at any time from "Cookie settings" at the bottom of any page.</p>
          {consent.gpc && !consent.decided && (
            <p className="rounded-xl bg-slate-100 p-3 text-slate-700">Your browser is sending a Global Privacy Control signal, so analytics and advertising stay off unless you turn them on here.</p>
          )}

          <div className="rounded-xl border border-slate-200 p-3">
            <div className="flex items-center justify-between gap-3">
              <p className="font-bold">Strictly necessary</p>
              <span className="badge">Always on</span>
            </div>
            <p className="mt-1 text-slate-600">Keeps you signed in, remembers your basket and view, and remembers this choice. The site can't work without it.</p>
          </div>

          <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-slate-200 p-3">
            <span>
              <span className="block font-bold">Analytics</span>
              <span className="mt-1 block text-slate-600">
                Lets Bandwagon measure how pages are used with Google Analytics and Firebase, and lets the club whose page you're viewing measure visits and ticket sales in its own Google Analytics account. Google may set cookies and receive your IP address and device details. Off by default.
              </span>
            </span>
            <input type="checkbox" role="switch" className="mt-1 h-6 w-6 shrink-0 accent-brand" checked={analytics} onChange={(e) => setAnalytics(e.target.checked)} aria-label="Analytics" />
          </label>

          <label className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-slate-200 p-3">
            <span>
              <span className="block font-bold">Advertising</span>
              <span className="mt-1 block text-slate-600">
                Lets the club whose page you're viewing measure its ads (for example on Google, Meta, TikTok, Snapchat or ChatGPT) using that club's own advertising accounts. Those companies may set cookies and receive your IP address, device details and what you viewed or bought. Off by default.
              </span>
            </span>
            <input type="checkbox" role="switch" className="mt-1 h-6 w-6 shrink-0 accent-brand" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} aria-label="Advertising" />
          </label>

          <p className="text-xs text-slate-500">
            We don't sell your personal information. We honor the Global Privacy Control signal. See our{' '}
            <Link to="/privacy" className="font-semibold underline" onClick={() => setOpen(false)}>privacy policy</Link>.
          </p>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <button className="btn-primary min-h-[44px]" onClick={() => save(false, false)}>Reject all</button>
            <button className="btn-primary min-h-[44px]" onClick={() => save(true, true)}>Accept all</button>
            <button className="btn-outline min-h-[44px]" onClick={() => save(analytics, marketing)}>Save choices</button>
          </div>
        </div>
      </Modal>
    </>
  )
}
