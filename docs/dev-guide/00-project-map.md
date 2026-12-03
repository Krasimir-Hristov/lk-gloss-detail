# 00 — Project Map

A one-line-per-area map of the repository at `d:\myProjects\lulezim_kodhimaj`. Read top-to-bottom for the mental model, then drill into `features/*.md`.

## What the project is

**LK Gloss & Detail** — a mobile car-detailing business platform (Stuttgart / Neuhausen auf den Fildern, Germany). Public site (home, services, AI assessment, booking, contact) + a protected admin portal, backed by Supabase (PostgreSQL + pgvector) and OpenRouter AI (LangGraph). Built with **Next.js 16 App Router + React 19 + TypeScript**, Tailwind CSS v4, Zustand, TanStack Query, Zod, next-intl.

## Top-level folders

| Path                                                    | Purpose                                                                                                                                                                                |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/`                                              | Next.js routes: `[locale]` pages (`page.tsx`, `layout.tsx`), `/api/*` route handlers                                                                                                   |
| `src/components/`                                       | Reusable UI: `layout/` (Navbar, Footer), `shared/` (modals, banners, JSON-LD, language switcher), `ui/` (shadcn-style primitives: Button, Card, Input, …)                              |
| `src/constants/`                                        | Site-wide constants: `site.ts`, `navigation.ts`, `contact.ts` (email/phone/WhatsApp)                                                                                                   |
| `src/config/`                                           | `aiModelsConfig.ts` — central AI model + fallback + timeout config                                                                                                                     |
| `src/features/`                                         | **Domain modules** (admin, assessment, booking, chatbot, contact, home, services). Each has `components/`, `hooks/`, `stores/`, `schemas/`, `actions/`, `types/`, `index.ts` barrel    |
| `src/i18n/`                                             | `next-intl` wiring: `locales.ts` (the 5 locales), `routing.ts`, `request.ts`                                                                                                           |
| `src/lib/`                                              | Infrastructure that isn't UI or a business feature: `ai/` (LangGraph graphs), `auth/`, `booking/`, `chatbot/`, `date/`, `http/`, `rateLimit.ts`, `iconMap.ts`, `supabase/`, `utils.ts` |
| `src/actions/`                                          | Global Server Actions (`booking.ts`, `contact.ts`)                                                                                                                                     |
| `src/proxy.ts`                                          | **The network perimeter** (no `middleware.ts`): header scrubbing, admin guard, rate limiting                                                                                           |
| `src/test/security/`                                    | Security-focused Vitest suites                                                                                                                                                         |
| `supabase/migrations/`                                  | Versioned SQL migrations: schema, RLS, Postgres functions, storage policies                                                                                                            |
| `messages/`                                             | Translation dictionaries (`de.json`, `en.json`, `el.json`, `sq.json`, `tr.json`)                                                                                                       |
| `scripts/`                                              | `verifyArchitecture.mjs` + seed/maintenance scripts (run with `pnpm tsx scripts/*.ts`)                                                                                                 |
| `e2e/`                                                  | Playwright end-to-end specs (admin, assessment, booking)                                                                                                                               |
| `docs/`                                                 | Older technical docs (some are stale — see [`README.md`](README.md) sticky note)                                                                                                       |
| `docs/dev-guide/`                                       | **This guide** — the accurate, current codebase map                                                                                                                                    |
| `design/`, `public/`, `.github/`, `.husky/`, `.agents/` | Design assets, static assets, CI workflows, git hooks, agent skill docs                                                                                                                |

## Key config files

| File                             | Purpose                                                                                                   |
| -------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `package.json`                   | Scripts (`dev`, `build`, `verify`, `test`, …) + all dependencies                                          |
| `next.config.ts`                 | `next-intl` plugin, server-action body limit (5 MB), security headers, Supabase image host                |
| `tsconfig.json`                  | Strict TS, `@/*` → `./src/*` alias                                                                        |
| `eslint.config.mjs`              | ESLint 9 flat config (no `any`, import order, etc.)                                                       |
| `scripts/verifyArchitecture.mjs` | The **architecture gate** (300-line limit, naming, arrow functions, no middleware, no `bg-gradient-to-*`) |
| `vitest.config.ts`               | Vitest (jsdom), alias `@`                                                                                 |
| `playwright.config.ts`           | Playwright E2E (5 browser projects)                                                                       |

## The dependency/flow at a glance

```
Browser
  → src/proxy.ts (scrub headers → admin guard → rate limit → i18n)
    → src/app/[locale]/** pages/layouts (RSC)
      → features/* components + stores (Zustand) + queries (TanStack Query)
        → src/app/api/** route handlers  OR  src/actions/** Server Actions
          → src/lib/supabase/** (Supabase)  /  src/lib/ai/** (LangGraph → OpenRouter)
            → PostgreSQL + pgvector (RLS enforced)
```

## Where things live (quick cheat-sheet)

- **Prices & services** → `services` table (managed via `/admin/services`).
- **AI pricing rule** → `src/lib/ai/assessmentAnalysisGraph.ts` → `calculateAssessmentPricing()`.
- **AI models** → `src/config/aiModelsConfig.ts`.
- **Phone / email / WhatsApp** → `src/constants/contact.ts`.
- **Navigation links** → `src/constants/navigation.ts`.
- **Locales** → `src/i18n/locales.ts` + `messages/*.json`.
- **Rate limits** → `src/lib/rateLimit.ts` + `src/proxy.ts`.
