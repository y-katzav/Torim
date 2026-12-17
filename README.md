<div dir="rtl">

# תורים

ניהול לקוחות, שירותים ותורים לנותני שירות עצמאיים, עם גביית דמי ביטול (ברירת מחדל 5%) ישירות למסוף טרנזילה של כל נותן שירות.

</div>

## Stack
Next.js 16 (App Router) · React 19 · Tailwind 4 · Supabase (Postgres + Auth + RLS) · Tranzila (one terminal per provider).

## Setup
1. Create a Supabase project. In the SQL editor run `supabase/schema.sql` once.
2. `cp .env.example .env.local` and fill in the Supabase URL, anon key and **service role key**, plus
   `PAYMENTS_SECRET_KEY` (`openssl rand -base64 32`).
3. Supabase → Authentication → URL configuration: add `http://localhost:3000/auth/callback` (and your production URL) to redirect URLs.
4. `npm install && npm run dev`

`USE_MOCK_PAYMENTS=true` (the default) replaces the Tranzila iframe with a mock card form and simulates charges.
In mock mode a card ending in `0002` is saved but declines when charged.

## How it fits together
| Area | Where |
|---|---|
| Schema, RLS, column grants, RPCs | `supabase/schema.sql` |
| SQL access-rule tests (plain Postgres) | `supabase/tests/` |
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
- Confirm with Tranzila: tokenization (`TranzilaTK`) and verify-only (`tranmode=VK`) are enabled on each terminal, and the field names in `lib/payments/tranzila.ts` match your API version.
- Set the terminal's notify URL to `https://<domain>/api/payments/tranzila/callback`.
- Harden the token callback (see the TODO in `handleTokenCallback`): verify the transaction with Tranzila or allow-list Tranzila's IPs.
- Run a full flow on a Tranzila test terminal, then set `USE_MOCK_PAYMENTS=false`.
- A booking left in `charge_pending` means the charge outcome is unknown (network error). Reconcile it in the Tranzila portal.
