import { Link } from 'react-router-dom'

const PILLARS = [
  {
    n: '01',
    t: 'Sell more tickets',
    d: 'Set your ticket types once and every game gets them. Add season tickets, cap each game, and sell at the door too.',
    pts: ['Single-game and season tickets', 'Your own ticket types and prices', 'Cash and card sales at the gate', 'Paid straight to your club'],
  },
  {
    n: '02',
    t: 'Fill the gate',
    d: 'Every ticket has its own QR code. Volunteers scan with any phone, and used or wrong-game tickets are flagged on the spot.',
    pts: ['Unique QR code on every ticket', 'Scan with a phone camera', 'Tickets by email and in the app', 'Season tickets add new games for you'],
  },
  {
    n: '03',
    t: 'Gather your crowd',
    d: 'Give fans one place to follow you. Your club page carries your colours, banner, socials, videos, venue and sponsors.',
    pts: ['A page branded as your club', 'Fans follow and come back', 'YouTube, socials and venue info', 'A spot for your sponsors'],
  },
]

const FAN_POINTS = [
  { t: 'Every game, one place', d: 'Find your club, see what is coming up and buy in a couple of taps.' },
  { t: 'Your ticket, on your phone', d: 'It lands in your email and sits in My tickets, ready to scan.' },
  { t: 'Back your club directly', d: 'Your money goes straight to the club, and you see the full price before you pay.' },
]

const STEPS = [
  { n: '1', t: 'Create your club', d: 'Add your name, colours and logo, then your teams.' },
  { n: '2', t: 'Connect payments', d: 'A short Stripe setup so sales reach your bank.' },
  { n: '3', t: 'Add games and sell', d: 'Add them one by one or import a whole schedule from a spreadsheet.' },
]

/** A made-up ticket for the hero, clearly an example. */
function TicketMock() {
  const cells = '1110111011100010101101001110110101010011011101011010110010101011101110100101011'.split('')
  return (
    <div className="mx-auto w-full max-w-[19rem] rotate-2 rounded-3xl bg-white p-5 text-ink shadow-2xl ring-1 ring-black/5">
      <p className="text-xs font-bold uppercase tracking-wide text-brand">Example ticket</p>
      <p className="mt-1 text-xl font-extrabold leading-tight">Riverside FC vs Hillcrest United</p>
      <p className="mt-1 text-sm text-slate-500">Saturday · 7:00 PM · Main Stadium</p>
      <div className="mx-auto mt-4 grid aspect-square w-40 grid-cols-9 gap-[2px] rounded-xl border-4 border-brand p-2" aria-hidden>
        {cells.map((c, i) => (
          <span key={i} className={c === '1' ? 'bg-brand' : 'bg-transparent'} />
        ))}
      </div>
      <p className="mt-3 text-center text-xs text-slate-500">Show this at the gate. Each code works once.</p>
    </div>
  )
}

export default function Landing() {
  return (
    <div>
      {/* Hero */}
      <section className="overflow-hidden bg-[#0C336A] px-4 pb-14 pt-10 text-white sm:pb-20 sm:pt-16">
        <div className="mx-auto grid max-w-5xl grid-cols-1 items-center gap-10 md:grid-cols-[1.3fr_1fr]">
          <div>
            <p className="mb-3 text-sm font-semibold uppercase tracking-wide text-accent">Ticketing for growing semi-pro clubs</p>
            <h1 className="text-4xl font-extrabold leading-[1.05] tracking-tight sm:text-6xl">
              Ticketing that keeps<br />more in your club.
            </h1>
            <p className="mt-5 max-w-xl text-lg text-white/80">
              Simple, low-cost ticketing for new and growing semi-pro teams in soccer, basketball, baseball, hockey and more. Sell, scan and grow your crowd, and put the money you save back into the club.
            </p>
            <div className="mt-7 grid grid-cols-1 gap-3 sm:max-w-md sm:grid-cols-2">
              <Link to="/signup?next=/create-club" className="btn-accent min-h-[52px] text-base">Create your club</Link>
              <Link to="/explore" className="btn min-h-[52px] border border-white/40 text-base text-white hover:bg-white/10">Browse events</Link>
            </div>
            <p className="mt-4 text-sm text-white/70">No setup fee. No monthly fee. A flat 2% only when you sell a ticket.</p>
            <ul className="mt-6 flex flex-wrap gap-2 text-xs font-semibold">
              {['Soccer', 'Basketball', 'Baseball', 'Hockey', 'And more'].map((t) => (
                <li key={t} className="rounded-full border border-white/25 px-3 py-1.5 text-white/90">{t}</li>
              ))}
            </ul>
          </div>
          <TicketMock />
        </div>
      </section>

      {/* Why */}
      <section className="px-4 py-14 sm:py-20">
        <div className="mx-auto max-w-3xl text-center">
          <img src="/logo-mark.png" alt="" className="mx-auto h-12 w-12" />
          <p className="mt-4 text-sm font-bold uppercase tracking-wide text-brand">Built for growing clubs</p>
          <h2 className="mt-1 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">Every dollar you don't spend on ticketing can go toward growth.</h2>
          <p className="mt-4 text-lg text-slate-600">
            New and growing clubs have a lot to pay for: pitches and courts, travel, equipment, players and staff. Ticketing infrastructure shouldn't take a big bite out of that.
          </p>
          <p className="mt-3 text-lg text-slate-600">
            That's why there are no setup or monthly fees here. You pay a flat 2% when you sell a ticket, so your costs grow only as your crowd does.
          </p>
        </div>
      </section>

      {/* Three jobs */}
      <section className="bg-white px-4 py-14 sm:py-20">
        <div className="mx-auto max-w-5xl">
          <p className="text-sm font-bold uppercase tracking-wide text-brand">For clubs</p>
          <h2 className="mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">Three jobs. One place.</h2>
          <p className="mt-2 max-w-2xl text-slate-600">Everything a growing club needs for game day, set up in an afternoon.</p>
          <div className="mt-8 grid grid-cols-1 gap-4 md:grid-cols-3">
            {PILLARS.map((p) => (
              <div key={p.n} className="flex flex-col rounded-2xl border border-slate-200 bg-slate-50 p-5">
                <span className="text-sm font-extrabold text-brand">{p.n}</span>
                <h3 className="mt-1 text-xl font-extrabold">{p.t}</h3>
                <p className="mt-2 text-sm text-slate-600">{p.d}</p>
                <ul className="mt-4 space-y-1.5 text-sm font-medium">
                  {p.pts.map((x) => (
                    <li key={x} className="flex gap-2">
                      <span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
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
      <section className="bg-[#0C336A] px-4 py-14 text-white sm:py-20">
        <div className="mx-auto grid max-w-5xl grid-cols-1 items-center gap-8 md:grid-cols-[auto_1fr]">
          <div className="text-center md:text-left">
            <p className="text-7xl font-extrabold leading-none tracking-tight text-accent sm:text-8xl">2%</p>
            <p className="mt-2 text-sm font-semibold uppercase tracking-wide text-white/70">flat, per ticket sold</p>
          </div>
          <div>
            <h2 className="text-3xl font-extrabold tracking-tight">Pricing that stays out of your way</h2>
            <ul className="mt-4 space-y-2 text-white/85">
              <li>No setup fee and no monthly fee. You only pay when you sell.</li>
              <li>You choose whether the club absorbs the fee or passes it to fans as a small booking fee.</li>
              <li>Ticket money goes to your club's own Stripe account, so you are never waiting on us.</li>
            </ul>
            <p className="mt-3 text-xs text-white/60">Card processing fees from Stripe apply separately.</p>
          </div>
        </div>
      </section>

      {/* Fans */}
      <section className="px-4 py-14 sm:py-20">
        <div className="mx-auto max-w-5xl">
          <p className="text-sm font-bold uppercase tracking-wide text-brand">For fans</p>
          <h2 className="mt-1 text-3xl font-extrabold tracking-tight sm:text-4xl">Getting to the game should be the easy part</h2>
          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {FAN_POINTS.map((p) => (
              <div key={p.t} className="card">
                <h3 className="font-bold">{p.t}</h3>
                <p className="mt-1 text-sm text-slate-600">{p.d}</p>
              </div>
            ))}
          </div>
          <div className="mt-6 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:flex sm:items-center sm:justify-between sm:gap-4">
            <div>
              <h3 className="text-lg font-extrabold">Looking for your club?</h3>
              <p className="text-sm text-slate-600">Browse the clubs on Bandwagon, follow your favourites and never miss a game.</p>
            </div>
            <div className="mt-3 flex flex-wrap gap-3 sm:mt-0">
              <Link to="/explore#clubs" className="btn-primary">Find a club</Link>
              <Link to="/explore" className="btn-outline">See upcoming games</Link>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="bg-white px-4 py-14 sm:py-20">
        <div className="mx-auto max-w-5xl">
          <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Get started in three steps</h2>
          <ol className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {STEPS.map((s) => (
              <li key={s.n} className="flex gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand font-extrabold text-onbrand">{s.n}</span>
                <div>
                  <h3 className="font-bold">{s.t}</h3>
                  <p className="mt-1 text-sm text-slate-600">{s.d}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Closing */}
      <section className="bg-[#0C336A] px-4 py-14 text-white sm:py-20">
        <div className="mx-auto max-w-5xl text-center">
          <h2 className="text-3xl font-extrabold tracking-tight sm:text-5xl">Put more of every ticket back into your club.</h2>
          <p className="mx-auto mt-3 max-w-xl text-white/75">Clubs can be set up today. Fans can start browsing right away.</p>
          <div className="mx-auto mt-7 grid max-w-md grid-cols-1 gap-3 sm:grid-cols-2">
            <Link to="/signup?next=/create-club" className="btn-accent min-h-[52px] text-base">Create your club</Link>
            <Link to="/explore" className="btn min-h-[52px] border border-white/40 text-base text-white hover:bg-white/10">Browse events</Link>
          </div>
        </div>
      </section>
    </div>
  )
}
