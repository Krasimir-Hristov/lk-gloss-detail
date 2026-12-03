# 02 — Getting Started (local setup)

## Prerequisites

| Tool       | Version / notes                                                             |
| ---------- | --------------------------------------------------------------------------- |
| Node.js    | 22 LTS (recommended)                                                        |
| pnpm       | 10.33+ (pinned via `packageManager` in `package.json`)                      |
| Supabase   | A project with PostgreSQL 15 + `pgvector` (region `eu-central-1` Frankfurt) |
| OpenRouter | An API key with credits (drives all AI)                                     |

> **No Resend / email provider is used.** AI + Supabase are the only external services.

## 1. Install

```bash
pnpm install
```

## 2. Environment variables (`.env`)

Required:

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=<project-url>.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...   # or NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SECRET_KEY=...                                    # or SUPABASE_SERVICE_ROLE_KEY

# AI
OPENROUTER_API_KEY=sk-or-...
```

Optional (site URL, secrets, model overrides):

```env
NEXT_PUBLIC_SITE_URL=https://lkglossanddetail.de
BOOKING_RECEIPT_SECRET=...        # falls back to SUPABASE_SECRET_KEY / SERVICE_ROLE_KEY
TRUSTED_PROXY_COUNT=1             # non-Vercel IP resolution (see 06-security.md)

# OpenRouter model overrides (Primary+Fallback) — see 05-ai-models.md
OPENROUTER_VISION_MODEL=google/gemini-2.5-flash
OPENROUTER_VISION_FALLBACK_MODEL=openai/gpt-4o-mini
OPENROUTER_SUMMARY_MODEL=openai/gpt-4o-mini
OPENROUTER_SUMMARY_FALLBACK_MODEL=google/gemini-2.5-flash
OPENROUTER_CHATBOT_MODEL=google/gemini-2.5-flash
OPENROUTER_CHATBOT_FALLBACK_MODEL=openai/gpt-4o-mini
OPENROUTER_TRANSLATION_MODEL=google/gemini-2.5-flash-lite
OPENROUTER_TRANSLATION_FALLBACK_MODEL=google/gemini-2.5-flash
```

## 3. Database

Deploy the migrations in `supabase/migrations/` in filename order:

```bash
npx supabase link --project-ref <your-ref>
npx supabase db push
```

The migration files are idempotent. Correct final migration order is listed in [`03-database.md`](03-database.md).

## 4. Seed initial data

```bash
pnpm tsx scripts/seed-services.ts    # services catalog
pnpm tsx scripts/seed-chatbot.ts     # chatbot knowledge base (with embeddings)
```

## 5. Create the single admin

> [!IMPORTANT]
> There is **no** `create-admin.ts` script (the README's reference is stale). The DB physically allows **at most one** admin. Do it manually:

1. Supabase → **Authentication → Users → Add user** (email + password, _Auto Confirm_ ON).
2. Supabase → **SQL Editor**:
   ```sql
   INSERT INTO public.profiles (id, role) VALUES ('<user_uuid>', 'admin')
   ON CONFLICT (id) DO UPDATE SET role = 'admin';
   ```
3. Supabase → **Authentication → Sign In / Providers** → turn **OFF** "Allow new users to sign up" (the DB `idx_profiles_single_admin` unique partial index also blocks a 2nd admin).

## 6. Run

```bash
pnpm dev
```

Open http://localhost:3000 (auto-routes to `/de`). Admin at `/de/admin/login`.

## Available scripts

| Script                          | What it does                                                       |
| ------------------------------- | ------------------------------------------------------------------ |
| `pnpm dev`                      | Next dev server (Turbopack)                                        |
| `pnpm build` / `pnpm start`     | production build / serve                                           |
| `pnpm typecheck`                | `next typegen && tsc --noEmit`                                     |
| `pnpm lint` / `pnpm lint:fix`   | ESLint / auto-fix                                                  |
| `pnpm test` / `pnpm test:watch` | Vitest                                                             |
| `pnpm test:e2e`                 | Playwright (needs `pnpm dev` running, or it boots its own)         |
| `pnpm verify:arch`              | `node scripts/verifyArchitecture.mjs` (architecture gate)          |
| `pnpm verify`                   | **full gate**: `verify:arch && typecheck && lint && test && build` |

> Every PR / phase must pass `pnpm verify` with 0 errors (see `AGENTS.md`).
