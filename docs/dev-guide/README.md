# LK Gloss & Detail — Developer Guide (Codebase Map)

> **Purpose:** This folder is your "come back after a year" map. It documents **what the code actually does today** (not the historical plan), so you can find any feature, understand it, and change a specific place quickly.
>
> **Audience:** the owner / maintainer / any developer (or AI agent) returning to the repo.
> **Language:** English.
> **Accuracy note:** Every file here was written after reading the actual `src/` and `supabase/` source. Paths, exports, formats, locales, models, and rate limits reflect the current code — not the (partially stale) `README.md`, `projectPlan.MD`, or older `docs/*.md`.

---

## How to use this guide

1. **New to the repo / refresh memory** → start with [`00-project-map.md`](00-project-map.md), then [`01-architecture.md`](01-architecture.md).
2. **Run it locally** → [`02-getting-started.md`](02-getting-started.md).
3. **Change a specific feature** → open the matching file in `features/` and jump to its **"Where to change X"** section.
4. **DB / RLS / migrations** → [`03-database.md`](03-database.md).
5. **i18n / locales** → [`04-i18n.md`](04-i18n.md).
6. **AI models / pricing** → [`05-ai-models.md`](05-ai-models.md).
7. **Security / rate limits** → [`06-security.md`](06-security.md).

---

## Index

| File                                             | What it covers                                                         |
| ------------------------------------------------ | ---------------------------------------------------------------------- |
| [00-project-map.md](00-project-map.md)           | Every top-level folder & its purpose (one line each)                   |
| [01-architecture.md](01-architecture.md)         | Request lifecycle, `src/proxy.ts`, layers, state, security model       |
| [02-getting-started.md](02-getting-started.md)   | Env vars, install, DB migrate/seed, run, `pnpm verify`                 |
| [03-database.md](03-database.md)                 | Tables, RLS, Postgres functions, storage, migrations                   |
| [04-i18n.md](04-i18n.md)                         | 5 locales, routing, how to add a string / locale                       |
| [05-ai-models.md](05-ai-models.md)               | `aiModelsConfig.ts`, Primary+Fallback, OpenRouter, pricing rule        |
| [06-security.md](06-security.md)                 | Proxy scrubbing, rate limits, RLS, single-admin lock, defense-in-depth |
| [features/home.md](features/home.md)             | Landing page sections, navigation, JSON-LD                             |
| [features/services.md](features/services.md)     | Services catalog (DB-driven), public query, icon map                   |
| [features/assessment.md](features/assessment.md) | Photo validation, swipe deck, analysis graph, report, RAM wipe         |
| [features/booking.md](features/booking.md)       | 4-step wizard, booking action, race safety, receipt cookie             |
| [features/contact.md](features/contact.md)       | Contact form → Supabase, WhatsApp/tel links                            |
| [features/chatbot.md](features/chatbot.md)       | RAG pipeline, embeddings, prompt builder, SSE streaming                |
| [features/admin.md](features/admin.md)           | Dashboard, appointments, services CRUD, KB, messages inbox             |

---

## The template used by every feature doc

Each `features/*.md` follows the same structure so you always know where to look:

1. **Purpose & user journey** — what the feature does, in plain language.
2. **File map** — a table of `file → responsibility → key exports`.
3. **Data & state flow** — server vs client, which store/query/DB is involved.
4. **"Where to change X"** — exact files (and concepts) to touch for common changes.
5. **Gotchas & security notes** — traps and non-obvious behavior.

---

## ⚠️ Stale docs — do not trust these blindly

The following established files describe an **older** version of the code. The current behavior is documented **here** (`dev-guide/`). Treat these as historical/oversimplified:

| File / claim                                                                              | Reality in current code                                                                                                                                           |
| ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `README.md`, `AGENTS.md`, `docs/I18N-GUIDE.md` say **3 locales** (`de`, `en`, `el`)       | **5 locales**: `de` (default), `en`, `el`, `sq`, `tr` — see [`04-i18n.md`](04-i18n.md)                                                                            |
| `README.md` / `projectPlan.MD` mention **Resend transactional email**                     | **No email provider at all.** Contact → `contact_submissions` table only. See [`features/contact.md`](features/contact.md)                                        |
| `projectPlan.MD` describes booking via **API routes** (`/api/booking/*`)                  | Booking is done via **Server Action** `createBooking` + Postgres RPC `create_booking`. No `/api/booking` routes. See [`features/booking.md`](features/booking.md) |
| `README.md` mentions a `create-admin.ts` script                                           | **No such script exists.** Admin is created manually (see [`02-getting-started.md`](02-getting-started.md))                                                       |
| `docs/DATABASE.md` lists `gallery_images`, `car_assessments` tables and 3 storage buckets | **No such tables/migrations exist.** Only 1 storage bucket (`gallery`) is used. See [`03-database.md`](03-database.md)                                            |
| `projectPlan.MD`/`docs/AI-ASSESSMENT-FLOW.md` say pricing uses **dirt-level multipliers** | **`dirtLevel` NEVER affects price or duration.** Price = `carSize` × DB `services` prices, `max = round(price * 1.15)`. See [`05-ai-models.md`](05-ai-models.md)  |

---

## How to keep this guide accurate

- When you change a feature, update its `features/*.md` file in the same commit.
- Keep the **file map** tables in sync with new/renamed files.
- If a "where to change" pointer moves, fix it immediately — stale pointers are worse than no pointers.
- `docs/dev-guide/` is plain Markdown (docs-as-code). It is versioned like the rest of the repo and is **not** a build/runtime dependency.
