<div dir="rtl">

# תורים

ניהול לקוחות, שירותים ותורים לנותני שירות עצמאיים, עם גביית דמי ביטול (ברירת מחדל 5%) ישירות למסוף טרנזילה של כל נותן שירות.

</div>

## Stack
Next.js 16 (App Router) · React 19 · Tailwind 4 · Supabase (Postgres + Auth + RLS) · Tranzila (one terminal per provider).

## Setup
**Full connection guide (Hebrew): [SETUP.md](SETUP.md).** Short version:
1. Create a Supabase project. In the SQL editor run `supabase/schema.sql` (safe to re-run).
2. `cp .env.example .env.local` and fill in the Supabase URL, anon key and **service role key**, plus
   `PAYMENTS_SECRET_KEY` (`openssl rand -base64 32`).
3. Supabase → Authentication → URL configuration: add `http://localhost:3000/auth/callback` (and your production URL) to redirect URLs.
4. `npm run check-setup` to verify, then `npm install && npm run dev`.

`USE_MOCK_PAYMENTS=true` (the default) replaces the Tranzila iframe with a mock card form and simulates charges.
In mock mode a card ending in `0002` is saved but declines when charged.
Any value other than exactly `false` keeps mock mode on.

## How it fits together
| Area | Where |
|---|---|
| Schema, RLS, column grants, RPCs | `supabase/schema.sql` |
| SQL access-rule tests (plain Postgres) | `supabase/tests/`, runner `scripts/run-sql-tests.mjs` |
| Unit tests (fees, crypto, callback parsing, env) | `tests/` (`npm test`) |
| Connection check | `scripts/check-setup.mjs` (`npm run check-setup`) |
| Tranzila module (iframe URL, token callback, charge) | `lib/payments/tranzila.ts` |
| Cancellation orchestration (free vs charged, lock → charge → record) | `lib/payments/cancellation.ts` |
| Encryption of TranzilaPW, signed callback state | `lib/payments/crypto.ts` |
| API routes | `app/api/**` |
| Provider / client dashboards | `components/provider`, `components/client` |

### Security rules worth knowing
- `providers.tranzila_pw_encrypted` and `provider_clients.tranzila_token` have **no column grant** for logged-in users.
  Browser queries must list columns explicitly (`SAFE_*_COLUMNS` in `lib/types.ts`); `select('*')` on those tables fails.
- Only the server (service role) saves tokens, records terms acceptance and charges fees.
- Booking price, fee %, cap and free-cancel window are snapshotted by a DB trigger at creation.

### Before going live with Tranzila
See the checklist in [SETUP.md](SETUP.md). In short: confirm tokenization (`TranzilaTK`),
verify-only (`tranmode=VK`) and custom-field (`pc_state`) echo on each terminal; set the
notify URL to `https://<domain>/api/payments/tranzila/callback`; run a full flow on a
Tranzila test terminal; only then set `USE_MOCK_PAYMENTS=false`.

Callback authenticity does not rely on the notify payload alone: the signed state carries
a one-time nonce (only its hash is stored, consumed atomically), supplier/amount/currency/
tranmode are validated, and the token is verified server-to-server against the provider's
terminal before it is stored (`TRANZILA_VERIFY_TRANMODE`). An IP allow-list is available
via `TRANZILA_NOTIFY_IPS`.

The iframe uses the DirectNG host (`directng.tranzila.com`); the legacy
`direct.tranzila.com` iframe loses support on 2027-01-01. Handshake V2 is optional
fraud prevention — do not enable it on a terminal unless the `thtk` flow is implemented,
since enabling it makes every transaction require a handshake token.

A booking left in `charge_pending` means the charge outcome is unknown (network error or
5xx). Never blind-retry: reconcile in the Tranzila portal, then mark it charged/not-charged
from the provider bookings screen.
