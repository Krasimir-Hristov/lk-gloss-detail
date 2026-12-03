# 03 — Database, RLS & Storage

> **Engine:** PostgreSQL 15 + `pgvector` (Supabase, `eu-central-1`). Migrations live in `supabase/migrations/` (all idempotent).

## Migration order (final, chronological)

1. `20240624000000_enable_pgvector.sql` — `CREATE EXTENSION vector` in `extensions` schema.
2. `20240624000002_create_services_table.sql` (and its earlier `_core_tables` twin) — `services`.
3. `20240624000004_restructure_services_table.sql` — plain-text → per-size pricing.
4. `20240709000001_create_booking_tables.sql` — `profiles`, `blocked_dates`, `appointments`, `appointment_services`.
5. `20240709000002_create_booking_rpc.sql` — `create_booking()` (later rewritten).
6. `20240714000001_create_chatbot_knowledge.sql` — `chatbot_knowledge` + `match_chatbot_docs()`.
7. `20240715000001_create_contact_submissions.sql` — `contact_submissions`.
8. `20240720000000_admin_auth_rls.sql` — admin services policies + `handle_new_user()` (briefly defaulted to `'admin'`).
9. `20240720000001_secure_profile_trigger.sql` — default role → `'user'`.
10. `20260720195813_admin_profiles_trigger.sql` — (re-defaulted to `'admin'`; **superseded** by #13).
11. `20260722000000_services_jsonb_i18n.sql` — `services.name`/`short_description` → `JSONB`.
12. `20260722000001_gallery_storage_policies.sql` — public `gallery` bucket + policies.
13. `20261125000001_admin_hardening_messages_booking_fix.sql` — single-admin lock, messages inbox columns, booking RPC fix, `update_appointment_with_services()`, KB `language = 'any'`.
14. `20261130000001_prelaunch_rls_and_booking_hardening.sql` — **drops public write policies** + hardens `create_booking()` + restricts RPC grants.

> `20240624000002_create_core_tables.sql` and `…_create_services_table.sql` are effectively duplicates (both create `services`); harmless due to `IF NOT EXISTS`.

## Tables (final state after all migrations)

### `profiles` — admin authorization

`id UUID PK REFERENCES auth.users(id) ON DELETE CASCADE` · `role text NOT NULL DEFAULT 'user'` · `created_at`.

- **RLS:** only "Users can read own profile" (`id = auth.uid()`). No client INSERT/UPDATE/DELETE.
- **Trigger** `handle_new_user()` inserts a `'user'` profile on every new `auth.users` row.
- **Single-admin guarantee:** `CREATE UNIQUE INDEX idx_profiles_single_admin ON profiles(role) WHERE role = 'admin'` — blocks a 2nd admin.

### `services` — detailing catalog (the pricing source of truth)

`id` UUID PK · `name JSONB NOT NULL` (`{de,en,el,sq,tr}`) · `short_description JSONB` · `icon text` · `image_url text` · `category text DEFAULT 'exterior'` · `price_small/medium/large/suv NUMERIC(10,2) NOT NULL DEFAULT 0` · `duration_hours NUMERIC(4,2) DEFAULT 1` · `active bool DEFAULT true` · `sort_order int` · `created_at`.

- **RLS:** public SELECT where `active = true` (or admin); admin ALL.
- **Indexes:** `idx_services_active`, `idx_services_sort`.

### `blocked_dates` — admin manual day-blocks

`id` · `blocked_date DATE NOT NULL UNIQUE` · `reason text` · `created_at`.

- **RLS:** public READ removed; only admin ALL remains.
- **Index:** `idx_blocked_dates_blocked_date`.

### `appointments` — customer bookings

`id` · `first_name,last_name,email,phone NOT NULL` · `car_description` · `booking_date DATE NOT NULL` · `status text DEFAULT 'confirmed'` · `created_at`.

- **Concurrency guard:** partial unique index `idx_appointments_active_booking_date ON (booking_date) WHERE status <> 'cancelled'`.
- **RLS:** public INSERT removed; only admin ALL. Booking writes go through `create_booking()` RPC (service role).
- **Indexes:** `idx_appointments_status`, `idx_appointments_booking_date`.

### `appointment_services` — junction (appointment ↔ service)

`appointment_id FK → appointments ON DELETE CASCADE` · `service_id FK → services ON DELETE CASCADE` · PK `(appointment_id, service_id)`.

### `chatbot_knowledge` — RAG knowledge base

`id` · `content text NOT NULL` · `embedding vector(1536)` · `metadata JSONB DEFAULT '{}'` (category/title/keywords) · `language text DEFAULT 'any'` · `created_at`.

- **Indexes:** HNSW `idx_chatbot_knowledge_embedding (embedding vector_cosine_ops)`, `idx_chatbot_knowledge_language`.
- **RLS:** public READ removed; admin ALL remains.

### `contact_submissions` — messages inbox

`id` · `name,email,phone NOT NULL` · `message text DEFAULT ''` · `status text DEFAULT 'unread' CHECK (status IN ('unread','read','archived'))` · `read_at timestamptz` · `created_at`.

- **RLS:** public INSERT removed; admin SELECT + UPDATE + DELETE remain.
- **Indexes:** `idx_contact_submissions_created_at`, `idx_contact_submissions_status_created`.

## Postgres functions (RPCs)

| Function                                                                                         | Returns                                              | Notes                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------ | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `create_booking(...)`                                                                            | `uuid`                                               | Atomic insert. Guards: Berlin past-date → `PAST_DATE`; service IDs active → `INVALID_SERVICES`; blocked → `DATE_BLOCKED`; concurrent active → `DATE_TAKEN` (UNIQUE). **Service role only.** |
| `update_appointment_with_services(...)`                                                          | `void`                                               | Atomic edit (update + re-insert junction). `APPOINTMENT_NOT_FOUND` → `P0002`. `authenticated` + `service_role`.                                                                             |
| `match_chatbot_docs(query_embedding vector(1536), match_count int=5, filter_language text=null)` | `TABLE(id, content, metadata, language, similarity)` | `SECURITY DEFINER` cosine similarity. `authenticated` + `service_role`.                                                                                                                     |

> All RPCs use `SECURITY DEFINER` + `SET search_path = ''` (no search-path hijack).

## Storage

- **Buckets in use:** one public `gallery` bucket.
  - Public `SELECT`.
  - Admin-only INSERT/UPDATE/DELETE (`profiles.role = 'admin'`).
- Admin service images upload as `services/<uuid>.<ext>` in `gallery` (`uploadServiceImage`), MIME-limited to JPEG/PNG/WebP, max 5 MB.
- **No** `car-assessment-images` bucket and **no** `gallery_images` table exist — assessment photos never touch storage (browser RAM only, wiped after analysis).

> `docs/DATABASE.md` mentions extra tables (`gallery_images`, `car_assessments`, `service_vectors`) and 3 buckets — those do **not** exist in the migrations. Trust this file.
