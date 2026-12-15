# Bandwagon Tickets

Sports ticketing for grassroots and semi-pro clubs. One React + Vite + TypeScript single-page app (no server-side rendering, so it can be wrapped with Capacitor for iOS and Android), on Supabase (Postgres, Auth, Storage, Edge Functions).

Areas of the app, all in one codebase and separated by role:

| Area | Route | Who |
| --- | --- | --- |
| Fan app | `/`, `/club/:slug`, `/fixture/:clubSlug/:id`, `/wallet`, `/account` | everyone |
| Club admin | `/admin/*` | club owners and admins |
| Scanner | `/scan` | club staff (any club role) |
| Bandwagon HQ | `/hq/*` | platform owner (`platform_admins` table) |

After signing in, a club admin chooses **Fan view** or **Club admin** (and can switch from the account menu). The admin top bar always has a **Scan tickets** button.

## Run it locally

```bash
cp .env.example .env.local      # already points at the Bandwagon Supabase project
npm install
npm run dev
```

`npm run build` makes the static site in `dist/`. Host it on Vercel, Netlify or Cloudflare Pages (`vercel.json` and `public/_redirects` handle single-page routing).

## Database

`supabase/migrations/` holds every migration, in order. They are already applied to the Bandwagon project. Row Level Security is on for every table; money is stored as integer cents.

Key rules enforced in the database:

- Club admins can only see and change their own club's data. Fans only see their own orders and tickets.
- Only the platform owner can change a club's fee rate, waive the fee, or change payment accounts (`club_billing`).
- Orders, tickets and the fee ledger are created only by server code (`fulfill_order`, `record_refund`), never from the browser.
- Every ticket is for exactly one game and has its own unguessable QR token.

## Edge Functions (`supabase/functions/`)

| Function | What it does |
| --- | --- |
| `create-checkout` | Works out the fee and starts a Stripe Checkout on the club's connected account |
| `stripe-webhook` | Verifies Stripe's signature, then creates the order, tickets and fee ledger row (once) |
| `cancel-game` | Club admin cancels a game: refunds single-game orders in full, voids every ticket for it, emails fans; safe to rerun |
| `send-game-cancelled-email` | The cancellation email for one order (called only by `cancel-game`) |
| `stripe-connect` | Connects a club's Stripe account and checks its status |
| `scan-ticket` | Admits a ticket exactly once; logs every scan |
| `create-manual-order` | Box-office and complimentary orders (no Bandwagon fee) |
| `refund-order` | Full or partial refunds, returns the fee in proportion |
| `manage-team` | Lists team members; owner adds admins or gate staff by email |

### Secrets to set (Supabase dashboard → Edge Functions → Secrets)

- `STRIPE_SECRET_KEY`: your platform's Stripe secret key (use a test key first)
- `STRIPE_WEBHOOK_SECRET`: from the Stripe webhook below
- `REFUND_PLATFORM_FEE` (optional): leave unset to keep Bandwagon's fee when a club refunds; set to `true` to hand it back in proportion
- `SITE_URL`: the live web address of the app, e.g. `https://app.example.com`

### Stripe setup

1. Create a Stripe account, turn on **Connect**, and use test mode.
2. Add a webhook endpoint for **events on connected accounts**: `https://clloiwyeuziqpeqoiqtj.supabase.co/functions/v1/stripe-webhook`, listening to `checkout.session.completed`, `invoice.paid`, `customer.subscription.updated`, `customer.subscription.deleted`, `refund.created`, `refund.updated`, `charge.dispute.created`, `charge.dispute.updated`, `charge.dispute.closed` and `account.updated`. Copy its signing secret into `STRIPE_WEBHOOK_SECRET`. A dispute revokes the order's unused tickets straight away so they can't be scanned.
3. Sign in as a club admin → Settings → Payments → **Connect Stripe**.

## Fees

Bandwagon's fee is 3% of ticket face value by default (per-club override in HQ). Each club chooses at setup whether to **absorb** it or **pass it on** as a booking fee. HQ can waive it for any club. Box-office and complimentary orders carry no fee. Stripe's own processing fee is separate.

## Not built yet

Apple Wallet and Google Wallet passes, season tickets, bundles, memberships, promo codes, the fans CRM screens, campaigns and push notifications, Square, offline scanning, the Capacitor iOS/Android wrap. The database tables for most of these already exist.
