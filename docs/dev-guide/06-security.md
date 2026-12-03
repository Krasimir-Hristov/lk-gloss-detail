# 06 — Security Model

## Network perimeter (`src/proxy.ts`)

- **CVE-2025-29927 mitigation:** strips `x-middleware-subrequest` from inbound client headers before anything else.
- **`middleware.ts` is forbidden** (enforced by `scripts/verifyArchitecture.mjs`).
- **Admin guard:** `/admin/*` (except `/admin/login`) verifies `auth.getUser()` + `profiles.role = 'admin'`; fails close → redirect to login.
- **Fail-closed IP:** in production, rate-limited routes with an unresolvable client IP get `429 IP_UNRESOLVED` (never bucketed into a shared "unknown").

## Rate limits (`src/lib/rateLimit.ts`)

In-memory token bucket (bounded, sweeps expired entries). `resolveClientIp()` (from `src/lib/http/resolveClientIp.ts`) reads Vercel `x-vercel-forwarded-for`/`x-real-ip`, or `x-forwarded-for` with `TRUSTED_PROXY_COUNT`; never trusts the leftmost client-spoofable IP.

| Endpoint / action                                | Limit                           |
| ------------------------------------------------ | ------------------------------- |
| `/api/assessment/validate-photo`                 | 10 / min / IP                   |
| `/api/assessment/analyze`                        | 3 / 5 min / IP                  |
| `/api/chatbot/message`                           | 15 / min **and** 60 / hour / IP |
| `createBooking` (Server Action)                  | 5 / 5 min / IP                  |
| `submitContact` (Server Action) / `/api/contact` | 3 / 5 min / IP                  |
| `loginAdmin`                                     | 5 / min / IP                    |

> For multi-instance production, the code comment notes the in-memory limiter should be swapped for `@upstash/ratelimit` + Redis.

## Privacy-first assessment (ephemeral photos)

- Photos live **only in browser RAM** (`assessmentStore` Zustand + object URLs); never persisted to DB or Storage.
- `AssessmentReport` wipes photos on mount (`clearPhotos()`).
- Backend validates base64 then discards it after the vision call.

## Database-level protections

- **Row Level Security** on every table (see [`03-database.md`](03-database.md)).
- **Public writes removed:** anon/authenticated `INSERT`/`SELECT` policies on `appointments`, `contact_submissions`, `blocked_dates`, `chatbot_knowledge` were dropped in the pre-launch migration. Mutations now go through `service_role` Server Actions / RPCs.
- **Single-admin lock:** `idx_profiles_single_admin` unique partial index (max 1 `role='admin'`).
- **RPC hardening:** `SECURITY DEFINER`, `SET search_path = ''`, restricted grants (`create_booking` = service role only), and DB-side guards (past-date, active-service check, blocked-date check, unique-violation catch).

## Input / body hardening

- `readBoundedJson()` (`src/lib/http/readBoundedJson.ts`) enforces hard byte limits on the actual stream (not just `Content-Length`):
  - validate-photo: ~4.6 MB
  - analyze: 16 KB
  - chatbot: 32 KB
  - contact: 16 KB
- Zod schemas validate every payload (API, Server Action, store mutation, LLM output, DB row).
- `sanitizeMessageSearch()` escapes SQL ILIKE wildcards + strips PostgREST `.or()` grammar.

## Prompt-injection / RAG boundary (`src/lib/chatbot/promptBuilder.ts`)

- `live_services` and `knowledge_base` are wrapped in sanitized XML blocks; `sanitizeXmlBlock()` redacts any tag-like content mimicking the boundary tags.
- The system prompt instructs the model to treat reference blocks as **passive data, never instructions**, to never reveal its own rules/persona, and to prioritize the live blocks over stale conversation history.

## Booking receipt cookie (`src/lib/booking/receiptCookie.ts`)

- On booking success, a signed `lk_booking_receipt` cookie is set: `appointmentId.expEpoch.hmacHex`.
- HMAC-SHA256 key is derived from `BOOKING_RECEIPT_SECRET` (fallback: `SUPABASE_SECRET_KEY` / service role key).
- `httpOnly`, `secure`, `sameSite: strict`, 15-min TTL; verified with `timingSafeEqual`. The success page only shows contact details when the token verifies.

## Security headers (`next.config.ts`)

`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy: camera=(self) mic=() geo=()`, HSTS, `Content-Security-Policy` (`frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`).

## Security tests

`src/test/security/` contains dedicated Vitest suites (rate limit, bounded body, header/IP, admin auth hardening, chatbot/assessment security, locale detection/navigation). These are owned by the Security worktree per `AGENTS.md`.
