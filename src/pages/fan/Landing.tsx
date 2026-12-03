import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router-dom'

const NAVY = '#0C336A'

const SPORTS = ['Soccer', 'Basketball', 'Baseball', 'Hockey', 'Football', 'Rugby', 'Volleyball', 'Lacrosse']

const PILLARS = [
  {
    n: '01',
    k: 'Sell',
    t: 'Every way your fans buy',
    d: 'Single games, season tickets and yearly memberships, all from one dashboard. Set your prices once and every new game picks them up.',
    pts: ['Single-game and season tickets', 'Memberships with member pricing', 'Box office sales and comps', 'Payouts straight to your club'],
  },
  {
    n: '02',
    k: 'Scan',
    t: 'A gate that keeps moving',
    d: 'Every ticket carries its own QR code. Staff scan with any phone, and duplicates or wrong-game tickets are caught on the spot.',
    pts: ['A unique code on every ticket', 'Scan with any phone camera', 'Scanner-only access for volunteers', 'Tickets by email and in the app'],
  },
  {
    n: '03',
    k: 'Grow',
    t: 'A home for your supporters',
    d: 'A club page in your colours, with your schedule, venue, sponsors, video and socials. Fans follow you and come back for the next game.',
    pts: ['A page branded as your club', 'Space for your sponsors', 'Google Analytics built in', 'Export orders and members any time'],
  },
]

const FAN_POINTS = [
  { t: 'Every game in one place', d: 'Find your club, see what is coming up and check out in a few taps.' },
  { t: 'Your ticket, in your pocket', d: 'It arrives by email and waits in My tickets, ready to scan at the gate.' },
  { t: 'Your money backs your club', d: 'Payments go straight to the club, and the full price is shown before you pay.' },
]

const STEPS = [
  { n: '1', t: 'Create your club', d: 'Add your name, colours, crest and teams.' },
  { n: '2', t: 'Connect payouts', d: 'A short Stripe setup sends every sale to your bank.' },
  { n: '3', t: 'Publish your schedule', d: 'Add games one at a time, or import a full season from a spreadsheet.' },
]

/* ---------- Brand backgrounds (decorative, hidden from screen readers) ---------- */

/** Faint field markings: touchlines, halfway line, centre circle and boxes. */
function FieldLines({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden className={`pointer-events-none absolute inset-0 h-full w-full ${className}`} viewBox="0 0 1200 700" preserveAspectRatio="xMidYMid slice" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="40" y="40" width="1120" height="620" rx="4" />
      <line x1="600" y1="40" x2="600" y2="660" />
      <circle cx="600" cy="350" r="95" />
      <circle cx="600" cy="350" r="4" fill="currentColor" />
      <rect x="40" y="190" width="170" height="320" />
      <rect x="40" y="270" width="60" height="160" />
      <path d="M210 290 a70 70 0 0 1 0 120" />
      <rect x="990" y="190" width="170" height="320" />
      <rect x="1100" y="270" width="60" height="160" />
      <path d="M990 290 a70 70 0 0 0 0 120" />
    </svg>
  )
}

/** Sweeping arcs, like a three-point line or rows of stadium seating. */
function Arcs({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden className={`pointer-events-none absolute inset-0 h-full w-full ${className}`} viewBox="0 0 1200 600" preserveAspectRatio="xMaxYMid slice" fill="none" stroke="currentColor" strokeWidth="1.5">
      {[140, 200, 260, 320, 380, 440, 500, 560].map((r) => (
        <circle key={r} cx="1180" cy="300" r={r} />
      ))}
    </svg>
  )
}

/** Soft stadium-light glows. */
function Glow({ className, color }: { className: string; color: string }) {
  return <div aria-hidden className={`pointer-events-none absolute rounded-full blur-3xl ${className}`} style={{ background: color }} />
}

const dotGrid: CSSProperties = {
  backgroundImage: 'radial-gradient(rgba(12,51,106,0.09) 1px, transparent 1px)',
  backgroundSize: '22px 22px',
}

/** Simple line icons for each sport, drawn to match the brand. */
function SportIcon({ sport }: { sport: string }) {
  const p = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  const shapes: Record<string, ReactNode> = {
    Soccer: (
      <g {...p}>
        <circle cx="12" cy="12" r="10" />
        <path d="M12 8l3.8 2.76-1.45 4.48h-4.7L8.2 10.76z" fill="currentColor" />
        <path d="M12 8V2M15.8 10.76l5.7-1.86M14.35 15.24l3.55 4.86M9.65 15.24L6.1 20.1M8.2 10.76L2.5 8.9" />
      </g>
    ),
    Basketball: (
      <g {...p}>
        <circle cx="12" cy="12" r="10" />
        <path d="M12 2v20M2 12h20M4.9 4.9c2.8 2.8 2.8 11.4 0 14.2M19.1 4.9c-2.8 2.8-2.8 11.4 0 14.2" />
      </g>
    ),
    Baseball: (
      <g {...p}>
        <circle cx="12" cy="12" r="10" />
        <path d="M6.3 3.8c2.4 2.4 2.4 14 0 16.4M17.7 3.8c-2.4 2.4-2.4 14 0 16.4" />
        <path d="M6.6 7.2l1.6-.5M7.3 10.4l1.6-.2M7.3 13.6l1.6.2M6.6 16.8l1.6.5M17.4 7.2l-1.6-.5M16.7 10.4l-1.6-.2M16.7 13.6l-1.6.2M17.4 16.8l-1.6.5" />
      </g>
    ),
    Hockey: (
      <g {...p}>
        <ellipse cx="12" cy="9" rx="9" ry="3.5" />
        <path d="M3 9v6c0 1.9 4 3.5 9 3.5s9-1.6 9-3.5V9" />
      </g>
    ),
    Football: (
      <g {...p}>
        <path d="M3.6 20.4c-1.2-5.5 1-11.2 5.6-14.4 3.2-2.2 7.2-3 11.2-2.4 1.2 5.5-1 11.2-5.6 14.4-3.2 2.2-7.2 3-11.2 2.4z" />
        <path d="M9 15l6-6M10 12.2l1.8 1.8M11.6 10.6l1.8 1.8M13.2 9l1.8 1.8" />
      </g>
    ),
    Rugby: (
      <g {...p}>
        <ellipse cx="12" cy="12" rx="10.5" ry="6" transform="rotate(-35 12 12)" />
        <path d="M5.5 16.5c3-1 9-5.5 13-9.5M8.6 13.2l1.4 1.4M10.6 11.6l1.4 1.4M12.6 10l1.4 1.4" />
      </g>
    ),
    Volleyball: (
      <g {...p}>
        <circle cx="12" cy="12" r="10" />
        <path d="M11.1 7.1a16.55 16.55 0 0 1 10.9 4M12 12a12.6 12.6 0 0 1-8.7 5M16.8 13.6a16.55 16.55 0 0 1-9 7.5M20.7 17a12.8 12.8 0 0 0-8.7-5 13.3 13.3 0 0 1 0-10M6.3 3.8a16.55 16.55 0 0 0 1.9 11.5" />
      </g>
    ),
    Lacrosse: (
      <g {...p}>
        <path d="M3 21l9.3-9.3" />
        <path d="M12.3 11.7C9.6 9 10.6 3.4 15.2 2.9c3.9-.4 6.3 2.7 5.4 5.8-1 3.5-5.5 5.6-8.3 3z" />
        <path d="M13.2 6l5.6 5M15.6 3.4l4.3 4.2M12 9.2l7.4-5.4" />
        <circle cx="5.5" cy="6.5" r="2.2" />
      </g>
    ),
  }
  return (
    <svg viewBox="0 0 24 24" className="h-7 w-7 shrink-0" aria-hidden>
      {shapes[sport]}
    </svg>
  )
}

/**
 * Laid out like a real version-1 QR code (21x21): three 7x7 finder markers with separators,
 * timing lines, format strips and the dark module stay fixed; the data squares ripple in and out.
 */
const QR_N = 21
type QrCell = { on: boolean; fixed: boolean }
const QR_CELLS: QrCell[] = (() => {
  let seed = 11
  const rand = () => ((seed = (seed * 9301 + 49297) % 233280), seed / 233280)
  const cells: QrCell[] = []
  for (let r = 0; r < QR_N; r++) {
    for (let c = 0; c < QR_N; c++) {
      let cell: QrCell | null = null
      for (const [r0, c0] of [[0, 0], [0, QR_N - 7], [QR_N - 7, 0]]) {
        const y = r - r0
        const x = c - c0
        if (y >= -1 && y <= 7 && x >= -1 && x <= 7) {
          const inside = y >= 0 && y <= 6 && x >= 0 && x <= 6
          const ring = Math.max(Math.abs(y - 3), Math.abs(x - 3))
          cell = { on: inside && ring !== 2, fixed: true }
        }
      }
      if (!cell && (r === 6 || c === 6)) cell = { on: (r + c) % 2 === 0, fixed: true } // timing lines
      if (!cell && r === QR_N - 8 && c === 8) cell = { on: true, fixed: true } // dark module
      if (!cell && ((r === 8 && (c <= 8 || c >= QR_N - 8)) || (c === 8 && (r <= 8 || r >= QR_N - 8)))) cell = { on: rand() > 0.45, fixed: true } // format info
      cells.push(cell ?? { on: rand() > 0.5, fixed: false })
    }
  }
  return cells
})()

function AnimatedQR() {
  return (
    <div className="qr mx-auto mt-4 w-44 rounded-lg bg-white p-2.5 ring-1 ring-slate-200" aria-hidden>
      <div className="grid aspect-square" style={{ gridTemplateColumns: `repeat(${QR_N}, minmax(0, 1fr))` }}>
        {QR_CELLS.map((cell, i) => {
          if (cell.fixed) return <span key={i} className={cell.on ? 'bg-ink' : ''} />
          const r = Math.floor(i / QR_N)
          const c = i % QR_N
          return <span key={i} className={`bg-ink ${cell.on ? 'qr-on' : 'qr-off'}`} style={{ animationDelay: `${(r + c) * 55 + (i % 4) * 90}ms` }} />
        })}
      </div>
    </div>
  )
}

/** A made-up ticket for the hero, clearly an example. */
function TicketMock() {
  return (
    <div className="relative mx-auto w-full max-w-[19rem]">
      <div aria-hidden className="absolute inset-0 -rotate-3 translate-x-3 translate-y-3 rounded-3xl bg-accent/90" />
      <div className="relative rotate-2 rounded-3xl bg-white p-5 text-ink shadow-2xl ring-1 ring-black/5">
        <p className="text-xs font-bold uppercase tracking-wide text-brand">Example ticket</p>
        <p className="mt-1 text-xl font-extrabold leading-tight">Riverside FC vs Hillcrest United</p>
        <p className="mt-1 text-sm text-slate-500">Saturday · 7:00 PM · Main Stadium</p>
        <AnimatedQR />
        <div className="mt-4 border-t border-dashed border-slate-300 pt-3 text-center text-xs text-slate-500">Scan at the gate. Each code works once.</div>
      </div>
    </div>
  )
}

export default function Landing() {
  return (
    <div className="overflow-x-hidden">
      {/* Hero */}
      <section className="relative isolate overflow-hidden px-4 pb-16 pt-12 text-white sm:pb-24 sm:pt-20" style={{ background: `linear-gradient(160deg, #0A2A58 0%, ${NAVY} 55%, #103E80 100%)` }}>
        <FieldLines className="text-white/[0.06]" />
        <Glow className="-left-32 -top-32 h-96 w-96 opacity-40" color="radial-gradient(circle, rgba(245,158,11,0.55), transparent 70%)" />
        <Glow className="-bottom-40 right-0 h-[28rem] w-[28rem] opacity-50" color="radial-gradient(circle, rgba(56,128,255,0.45), transparent 70%)" />
        <div className="relative mx-auto grid max-w-5xl grid-cols-1 items-center gap-12 md:grid-cols-[1.35fr_1fr]">
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/5 px-3 py-1 text-xs font-bold uppercase tracking-wider text-accent">
              <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-accent" />
              Ticketing for semi-pro sports
            </p>
            <h1 className="text-4xl font-extrabold leading-[1.04] tracking-tight sm:text-6xl">
              Big-league ticketing for clubs <span className="text-accent">on the rise.</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-white/80">
              Sell tickets, season passes and memberships, move fans through the gate, and give your supporters a home online. You pay a flat 2% per ticket, and the rest of every sale stays with your club.
            </p>
            <div className="mt-8 grid grid-cols-1 gap-3 sm:max-w-md sm:grid-cols-2">
              <Link to="/signup?next=/create-club" className="btn-accent min-h-[52px] text-base">Start selling free</Link>
              <Link to="/explore" className="btn min-h-[52px] border border-white/40 text-base text-white hover:bg-white/10">Find a game</Link>
            </div>
            <p className="mt-4 text-sm text-white/65">No setup fee · No monthly fee · No minimums</p>
          </div>
          <TicketMock />
        </div>
      </section>

      {/* Sports band */}
      <section aria-label="Built for soccer, basketball, baseball, hockey, football, rugby, volleyball, lacrosse and more" className="relative overflow-hidden bg-accent py-4 text-ink" style={{ backgroundImage: 'repeating-linear-gradient(-45deg, rgba(255,255,255,0.12) 0 12px, transparent 12px 24px)' }}>
        <div aria-hidden className="marquee-mask">
          <div className="marquee-track">
            {[0, 1].map((copy) => (
              <ul key={copy} className="flex shrink-0 items-center">
                {SPORTS.map((s) => (
                  <li key={s} className="flex items-center gap-2.5 px-6 text-sm font-extrabold uppercase tracking-wider sm:px-8">
                    <SportIcon sport={s} />
                    {s}
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </div>
      </section>

      {/* Mission */}
      <section className="relative px-4 py-16 sm:py-24" style={dotGrid}>
        <div className="mx-auto max-w-5xl">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-sm font-bold uppercase tracking-wider text-brand">Why Bandwagon</p>
            <h2 className="mt-2 text-3xl font-extrabold leading-tight tracking-tight sm:text-5xl">Grow the club, not the overhead.</h2>
            <p className="mt-5 text-lg leading-relaxed text-slate-600">
              Semi-pro clubs run on tight budgets and big ambitions. Every dollar that goes to ticketing software is a dollar that doesn't go to facilities, travel, players or the matchday experience. We keep that cost as low as it can be, so what your supporters spend goes toward your club's next chapter.
            </p>
          </div>
          <div className="mx-auto mt-10 grid max-w-3xl grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              ['$0', 'to get started'],
              ['$0', 'per month'],
              ['2%', 'per ticket sold'],
            ].map(([big, small]) => (
              <div key={small} className="rounded-2xl border border-slate-200 bg-white px-5 py-6 text-center shadow-sm">
                <p className="text-4xl font-extrabold tracking-tight text-brand">{big}</p>
                <p className="mt-1 text-sm font-semibold text-slate-500">{small}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Platform */}
      <section className="relative overflow-hidden bg-white px-4 py-16 sm:py-24">
        <Arcs className="text-brand/[0.05]" />
        <div className="relative mx-auto max-w-5xl">
          <p className="text-sm font-bold uppercase tracking-wider text-brand">For clubs</p>
          <h2 className="mt-2 max-w-2xl text-3xl font-extrabold tracking-tight sm:text-5xl">Everything game day needs, in one place.</h2>
          <p className="mt-3 max-w-2xl text-lg text-slate-600">From the first on-sale to the last fan through the gate, set up in an afternoon.</p>
          <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-3">
            {PILLARS.map((p) => (
              <div key={p.n} className="group relative flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-50/80 p-6 backdrop-blur-sm">
                <span aria-hidden className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand to-accent" />
                <div className="flex items-baseline justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-accent">{p.k}</span>
                  <span className="text-3xl font-extrabold text-brand/15">{p.n}</span>
                </div>
                <h3 className="mt-2 text-xl font-extrabold">{p.t}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{p.d}</p>
                <ul className="mt-5 space-y-2 text-sm font-medium">
                  {p.pts.map((x) => (
                    <li key={x} className="flex gap-2">
                      <svg aria-hidden viewBox="0 0 16 16" className="mt-0.5 h-4 w-4 shrink-0 text-brand"><path fill="currentColor" d="M6.2 11.6 2.9 8.3l1.1-1.1 2.2 2.2 5.8-5.8 1.1 1.1z" /></svg>
                      {x}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section className="relative isolate overflow-hidden px-4 py-16 text-white sm:py-24" style={{ background: `linear-gradient(200deg, #103E80 0%, ${NAVY} 60%, #0A2A58 100%)` }}>
        <Arcs className="text-white/[0.06]" />
        <Glow className="-left-24 top-1/2 h-80 w-80 -translate-y-1/2 opacity-40" color="radial-gradient(circle, rgba(245,158,11,0.5), transparent 70%)" />
        <div className="relative mx-auto grid max-w-5xl grid-cols-1 items-center gap-10 md:grid-cols-[auto_1fr]">
          <div className="text-center md:text-left">
            <p className="text-8xl font-extrabold leading-none tracking-tighter text-accent sm:text-9xl">2%</p>
            <p className="mt-3 text-sm font-bold uppercase tracking-wider text-white/70">Flat, per ticket sold</p>
          </div>
          <div>
            <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">One simple rate. Nothing else.</h2>
            <ul className="mt-5 space-y-3 text-white/85">
              {[
                'No setup fee and no monthly subscription. You only pay when you sell.',
                'Absorb the fee, or pass it to fans as a small booking fee. Your call, per club.',
                "Sales land in your club's own Stripe account, so you're never waiting on a payout from us.",
                'Comps and box office sales carry no Bandwagon fee at all.',
              ].map((t) => (
                <li key={t} className="flex gap-3">
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  {t}
                </li>
              ))}
            </ul>
            <p className="mt-4 text-xs text-white/55">Stripe's standard card processing fees apply separately.</p>
          </div>
        </div>
      </section>

      {/* Fans */}
      <section className="relative px-4 py-16 sm:py-24" style={dotGrid}>
        <div className="mx-auto max-w-5xl">
          <p className="text-sm font-bold uppercase tracking-wider text-brand">For fans</p>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-5xl">Your seat, a few taps away.</h2>
          <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {FAN_POINTS.map((p) => (
              <div key={p.t} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <h3 className="font-extrabold">{p.t}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{p.d}</p>
              </div>
            ))}
          </div>
          <div className="relative mt-6 overflow-hidden rounded-2xl p-6 text-white sm:flex sm:items-center sm:justify-between sm:gap-6" style={{ background: NAVY }}>
            <FieldLines className="text-white/[0.07]" />
            <div className="relative">
              <h3 className="text-xl font-extrabold">Looking for your club?</h3>
              <p className="mt-1 text-sm text-white/75">Browse clubs, follow your favourites and never miss a game.</p>
            </div>
            <div className="relative mt-4 flex flex-wrap gap-3 sm:mt-0">
              <Link to="/explore#clubs" className="btn-accent">Find a club</Link>
              <Link to="/explore" className="btn border border-white/40 text-white hover:bg-white/10">Upcoming games</Link>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="bg-white px-4 py-16 sm:py-24">
        <div className="mx-auto max-w-5xl">
          <p className="text-sm font-bold uppercase tracking-wider text-brand">Getting started</p>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-5xl">Live in an afternoon.</h2>
          <ol className="relative mt-10 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <span aria-hidden className="absolute left-0 right-0 top-[2.1rem] hidden h-0.5 bg-gradient-to-r from-brand/20 via-accent/60 to-brand/20 sm:block" />
            {STEPS.map((s) => (
              <li key={s.n} className="relative rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand font-extrabold text-onbrand ring-4 ring-white">{s.n}</span>
                <h3 className="mt-3 font-extrabold">{s.t}</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{s.d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Closing */}
      <section className="relative isolate overflow-hidden px-4 py-20 text-white sm:py-28" style={{ background: `linear-gradient(135deg, ${NAVY} 0%, #0A2A58 60%, #1a2f55 100%)` }}>
        <FieldLines className="text-white/[0.06]" />
        <Glow className="left-1/2 top-0 h-96 w-[40rem] -translate-x-1/2 -translate-y-1/2 opacity-50" color="radial-gradient(ellipse, rgba(245,158,11,0.5), transparent 70%)" />
        <div className="relative mx-auto max-w-3xl text-center">
          <h2 className="text-4xl font-extrabold leading-tight tracking-tight sm:text-6xl">Your club is going places. <span className="text-accent">Bring your fans with you.</span></h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-white/75">Set up your club today and sell your first ticket this week.</p>
          <div className="mx-auto mt-8 grid max-w-md grid-cols-1 gap-3 sm:grid-cols-2">
            <Link to="/signup?next=/create-club" className="btn-accent min-h-[52px] text-base">Start selling free</Link>
            <Link to="/explore" className="btn min-h-[52px] border border-white/40 text-base text-white hover:bg-white/10">Find a game</Link>
          </div>
        </div>
      </section>
    </div>
  )
}
