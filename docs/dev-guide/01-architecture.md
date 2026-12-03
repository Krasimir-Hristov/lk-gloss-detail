# 01 — Architecture & Request Lifecycle

## High-level principles (enforced by `scripts/verifyArchitecture.mjs`)

1. **No middleware** — Next.js `middleware.ts` is forbidden. The network perimeter is a single file: `src/proxy.ts` (the `proxy.ts` convention). This is also the CVE-2025-29927 mitigation point.
2. **Arrow-function React components** — `const Foo: React.FC<Props> = () => {}`. The `function` keyword is reserved for plain helpers.
3. **PascalCase.tsx / camelCase.ts** — components vs logic/helpers/schemas/actions/tests. Enforced by the arch gate.
4. **Max 300 lines per `src/` file** — split larger modules.
5. **Tailwind v4** — `bg-linear-to-*` only; `bg-gradient-to-*` is rejected.
6. **No `any`** — strict interfaces, `unknown` + type guards, Zod everywhere at boundaries.
7. **No `..` inside `@/` imports** — use canonical `@/…` paths.
8. **Domain isolation** — `src/features/*` own their slice; cross-feature imports go through `index.ts` barrels.

## Request lifecycle (`src/proxy.ts`)

Every request passes through `proxy()`:

1. **Header scrubbing** — deletes `x-middleware-subrequest` from inbound client headers (prevents auth-bypass spoofing), then sets `x-pathname`.
2. **Route classification**:
   - `/admin/*` (except `/admin/login`) → **admin guard** (see below).
   - `/api/assessment/*` → **rate limit** (`validate-photo` bucket, `analyze` bucket).
   - `/api/chatbot/*` → **rate limit** (per-minute + hourly buckets).
   - everything else → delegate to `next-intl` middleware.
3. **Fail-closed IP perimeter** — if `resolveClientIp()` returns `"unknown"` in production, rate-limited routes are rejected with `429 IP_UNRESOLVED` (never bucketed into a shared "unknown" entry).

### Admin guard

- For protected routes, `proxy` creates a `@supabase/ssr` server client from request cookies, calls `supabase.auth.getUser()`, then `isAdminUser(supabase, user.id)` (checks `profiles.role = 'admin'`).
- Unauthenticated / non-admin → `302` redirect to `/{locale}/admin/login`.
- Errors during the check → fail **closed** (redirect to login).

### Matcher

`config.matcher` covers `/api/assessment/:path*`, `/api/chatbot/:path*`, and all non-static/non-API routes for i18n.

## Application layers

| Layer                  | Files                                                                                               | Notes                                                                           |
| ---------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| **Edge proxy**         | `src/proxy.ts`                                                                                      | header scrubbing, admin guard, rate limiting                                    |
| **Presentation (RSC)** | `src/app/[locale]/**`                                                                               | Server Components by default; `"use client"` only where interactivity is needed |
| **Feature modules**    | `src/features/*`                                                                                    | components, hooks, stores, schemas, actions, types — exported via `index.ts`    |
| **Data access**        | `src/app/api/**` (route handlers) + `src/actions/**` & `src/features/*/actions/**` (Server Actions) | Zod-validated inputs; `try/catch` everywhere                                    |
| **Data & AI**          | `src/lib/supabase/**`, `src/lib/ai/**`                                                              | Supabase clients; LangGraph graphs over OpenRouter                              |

## State management

- **Server state** → `@tanstack/react-query` (`Providers.tsx` sets up a single `QueryClient`, staleTime 5 min, retry 1). Used by the assessment hooks.
- **Client/wizard state** → `zustand`. Three stores:
  - `assessmentStore` (photo intake, swipe selection, result) — RAM-only photos.
  - `bookingStore` (4-step form state).
  - `useChatbot` (chat messages, open state).
- **Validation** → `zod` v4 at every boundary (forms, API payloads, Server Action inputs, store mutations, LLM structured output, DB rows).

## Supabase clients (three roles)

| Factory               | File                          | Role                                     | Used by                                                                    |
| --------------------- | ----------------------------- | ---------------------------------------- | -------------------------------------------------------------------------- |
| `createClient`        | `src/lib/supabase/client.ts`  | browser (anon/publishable)               | client components                                                          |
| `createClient`        | `src/lib/supabase/server.ts`  | SSR (reads/writes cookies)               | Server Components, Server Actions, `proxy` (its own inline client)         |
| `createServiceClient` | `src/lib/supabase/service.ts` | **service role** (singleton, no session) | anything that must bypass RLS (booking RPC, contact insert, service reads) |

> Env keys are resolved via `src/lib/supabase/env.ts`:
>
> - public: `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or legacy `…_ANON_KEY`).
> - service: `NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SECRET_KEY` (or legacy `SUPABASE_SERVICE_ROLE_KEY`).

## Authorization (defense in depth)

1. **Layer 1 — Edge proxy** (`src/proxy.ts`) blocks unauthenticated `/admin/*`.
2. **Layer 2 — Server layout** (`src/app/[locale]/admin/(dashboard)/layout.tsx` + each admin page) re-checks via `getCachedAdminSession()`, redirecting to login.
3. **Layer 3 — every admin Server Action** re-runs `requireAdmin()` before touching the DB.
4. **Layer 4 — Database RLS** enforces `profiles.role = 'admin'` for admin rows.

`getCachedAdminSession()` (`src/lib/auth/requireAdmin.ts`) uses React's `cache()` so the Supabase auth + role check runs **at most once per request**.

## Security headers (`next.config.ts`)

Applied to all responses: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy: camera=(self)`, HSTS, and a restrictive `Content-Security-Policy` (`frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'`). Server Actions are limited to 5 MB body. Supabase image host is whitelisted for `next/image`.

> Full security inventory (rate limits, RLS, single-admin lock, prompt-injection guards) is in [`06-security.md`](06-security.md).
