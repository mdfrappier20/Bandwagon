import { Link } from 'react-router-dom'

const FAN_POINTS = [
  { t: 'Every game, one place', d: 'Find your club, see what is coming up and buy in a couple of taps. No hunting through group chats or cash at the gate.' },
  { t: 'Your ticket, ready on your phone', d: 'Each ticket has its own QR code. It lands in your email and sits in My tickets, so getting in is quick.' },
  { t: 'Backing your club directly', d: 'Your ticket money goes straight to the club, and you can see the full price before you pay.' },
]

const CLUB_POINTS = [
  { t: 'Simple, flat fee', d: 'A flat 2% per sale. You choose whether the club absorbs it or passes it on to fans as a small booking fee.' },
  { t: 'Paid straight to your club', d: 'Sales go to your club\'s own Stripe account, so you are never waiting on us to send money on.' },
  { t: 'Scan at the gate with any phone', d: 'Volunteers open Scan tickets and point the camera. Used, invalid and wrong-game tickets are flagged on the spot.' },
  { t: 'Your teams, your look', d: 'Add every team with its own logo, then use your club colours and crest across the page fans see.' },
  { t: 'Sell at the door too', d: 'Record cash and card sales from the admin side so your numbers stay in one place.' },
]

const STEPS = [
  { n: '1', t: 'Create your club', d: 'Add your name, colours and logo, then your teams.' },
  { n: '2', t: 'Connect payments', d: 'A short Stripe setup so ticket sales reach your bank.' },
  { n: '3', t: 'Add a game and sell', d: 'Pick your team, add the opponent and set ticket prices. Share the link.' },
]

export default function Landing() {
  return (
    <div>
      {/* Hero */}
      <section className="bg-[#0C336A] px-4 pb-14 pt-10 text-white sm:pb-20 sm:pt-16">
        <div className="mx-auto max-w-5xl">
          <p className="mb-3 text-sm font-semibold uppercase tracking-wide text-accent">Ticketing for local and club sport</p>
          <h1 className="max-w-2xl text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
            Fill the stands.<br />Skip the hassle.
          </h1>
          <p className="mt-4 max-w-xl text-lg text-white/80">
            Bandwagon helps fans find and buy tickets to their club's games, and gives clubs a simple way to sell, scan and keep track of it all.
          </p>
          <div className="mt-7 grid grid-cols-1 gap-3 sm:max-w-xl sm:grid-cols-2">
            <Link to="/explore" className="btn-accent min-h-[52px] text-base">Browse events</Link>
            <Link to="/explore#clubs" className="btn min-h-[52px] border border-white/40 text-base text-white hover:bg-white/10">Find a club</Link>
          </div>
          <p className="mt-4 text-sm text-white/70">
            Running a club?{' '}
            <Link to="/signup?next=/create-club" className="font-semibold text-white underline underline-offset-2">Create your club</Link>
          </p>
        </div>
      </section>

      {/* Fans */}
      <section className="px-4 py-12 sm:py-16">
        <div className="mx-auto max-w-5xl">
          <p className="text-sm font-bold uppercase tracking-wide text-brand">For fans</p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">Getting to the game should be the easy part</h2>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {FAN_POINTS.map((p) => (
              <div key={p.t} className="card">
                <h3 className="font-bold">{p.t}</h3>
                <p className="mt-1 text-sm text-slate-600">{p.d}</p>
              </div>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/explore" className="btn-primary">See upcoming games</Link>
            <Link to="/explore#clubs" className="btn-outline">Browse clubs</Link>
          </div>
        </div>
      </section>

      {/* Clubs */}
      <section className="bg-white px-4 py-12 sm:py-16">
        <div className="mx-auto max-w-5xl">
          <p className="text-sm font-bold uppercase tracking-wide text-brand">For clubs</p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight sm:text-3xl">Run game day without the spreadsheet</h2>
          <p className="mt-2 max-w-2xl text-slate-600">
            Everything a volunteer-run club needs to sell tickets and get fans through the gate, set up in an afternoon.
          </p>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {CLUB_POINTS.map((p) => (
              <div key={p.t} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <h3 className="font-bold">{p.t}</h3>
                <p className="mt-1 text-sm text-slate-600">{p.d}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="px-4 py-12 sm:py-16">
        <div className="mx-auto max-w-5xl">
          <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Up and running in three steps</h2>
          <ol className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
            {STEPS.map((s) => (
              <li key={s.n} className="card flex gap-3">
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

      {/* Closing call to action */}
      <section className="bg-[#0C336A] px-4 py-12 text-white">
        <div className="mx-auto flex max-w-5xl flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-2xl font-extrabold tracking-tight">Ready when you are</h2>
            <p className="mt-1 text-white/75">Fans can start browsing right away. Clubs can be set up today.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/explore" className="btn-accent">Browse events</Link>
            <Link to="/signup?next=/create-club" className="btn border border-white/40 text-white hover:bg-white/10">Create your club</Link>
          </div>
        </div>
      </section>
    </div>
  )
}
