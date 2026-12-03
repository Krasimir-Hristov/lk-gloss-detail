# Feature — Admin Portal (`/admin`)

## Purpose & user journey

A closed admin dashboard for the single business owner. Login (email/password) → dashboard → manage **Appointments**, **Messages inbox**, **Services CRUD**, and the **Chatbot knowledge base**. Access is gated at 4 layers (proxy → server layout → every action → RLS).

## Auth & access

| File                                            | Responsibility                                                               |
| ----------------------------------------------- | ---------------------------------------------------------------------------- |
| `src/proxy.ts`                                  | Blocks `/admin/*` unless authenticated + admin (layer 1)                     |
| `src/app/[locale]/admin/(dashboard)/layout.tsx` | Server layout re-checks session, renders sidebar/mobile nav (layer 2)        |
| `src/lib/auth/requireAdmin.ts`                  | `getCachedAdminSession()` (react `cache`, 1 call/request) + `requireAdmin()` |
| `src/features/admin/utils/auth.ts`              | `isAdminUser()` — checks `profiles.role = 'admin'`                           |
| `src/features/admin/actions/auth.ts`            | `loginAdmin()` (rate-limited, role-checked), `logoutAdmin()`                 |
| `src/features/admin/schemas/authSchema.ts`      | `LoginSchema` + error types                                                  |
| `src/app/[locale]/admin/login/page.tsx`         | Login form (RHF + Zod)                                                       |

Every admin Server Action starts with `const auth = await requireAdmin(); if (!auth.authorized) return …`.

## Sections & page files

| Route                 | Page (`src/app/[locale]/admin/(dashboard)/`) | Server actions                                                                       | Manager component                                                                                      |
| --------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `/admin`              | `page.tsx`                                   | `getDashboardOverviewAction`, `getAdminSidebarCountsAction` (`actions/dashboard.ts`) | `DashboardMetricsGrid`, `QuickActionsBar`, `Todays/UpcomingAppointmentsWidget`, `RecentMessagesWidget` |
| `/admin/appointments` | `appointments/page.tsx`                      | `getAdminAppointments`, `getAvailableServices`, `getBlockedDates`                    | `AppointmentsManager` (calendar + list + detail/edit/block modes)                                      |
| `/admin/messages`     | `messages/page.tsx`                          | `getAdminMessages`                                                                   | `MessagesManager` (filter/paginate/status/detail)                                                      |
| `/admin/services`     | `services/page.tsx`                          | `getAdminServices`                                                                   | `ServicesManager` (table + modal CRUD)                                                                 |
| `/admin/chatbot-kb`   | `chatbot-kb/page.tsx`                        | `getKnowledgeEntriesAction`                                                          | `KnowledgeList` + editor + semantic-search tester                                                      |

## Server actions (by domain)

| File                              | Exported actions                                                                                                           |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `actions/dashboard.ts`            | `getDashboardOverviewAction`, `getAdminSidebarCountsAction`                                                                |
| `actions/appointments.ts`         | `getAdminAppointments`, `getAvailableServices` (+ re-exports)                                                              |
| `actions/appointmentMutations.ts` | `updateAppointmentStatus`, `deleteAppointment`, `editAppointment` (RPC `update_appointment_with_services`)                 |
| `actions/blockedDates.ts`         | `getBlockedDates`, `blockDate`, `blockDateRange` (≤60 days, conflict detection), `unblockDate`                             |
| `actions/messages.ts`             | `getAdminMessages` (filter/search/page), `updateMessageStatus`, `markAllMessagesRead`, `deleteMessage`                     |
| `actions/services.ts`             | `getAdminServices`, `uploadServiceImage` (+ re-exports)                                                                    |
| `actions/serviceMutations.ts`     | `createService`, `updateService`, `toggleServiceActive`, `deleteService` (with AI translation + image cleanup)             |
| `actions/knowledge.ts`            | `getKnowledgeEntriesAction`, `saveKnowledgeEntryAction` (embeds), `deleteKnowledgeEntryAction`, `testSemanticSearchAction` |
| `actions/auth.ts`                 | `loginAdmin`, `logoutAdmin`                                                                                                |

## Services CRUD + AI translation

- Schema: `src/features/admin/schemas/servicesSchema.ts` (`ServiceInputSchema`, `LocalizedTextPartialSchema`, …).
- Create/update uses `translateServicePair()` (`src/lib/ai/translation.ts`) to auto-translate name/description into all 5 locales, then merges manual overrides (`src/lib/admin/serviceHelpers.ts`).
- Images: `uploadServiceImage` → Supabase `gallery` bucket (`services/<uuid>.<ext>`, ≤5 MB, JPEG/PNG/WebP). `deleteService` also removes its gallery image.

## Knowledge base (RAG admin)

- `chatbot_knowledge` rows: `content` + `embedding` (text-embedding-3-small) + `metadata` (category/title/keywords) + `language = 'any'`.
- Categories (`schemas/knowledge.ts`): `company_policy`, `booking_process`, `mobile_service`, `b2b`, `faq`, `general`.
- `saveKnowledgeEntryAction` embeds `title + "\n\n" + content` and upserts; `testSemanticSearchAction` runs `match_chatbot_docs` live.

## Messages inbox

- `contact_submissions` with status `unread`/`read`/`archived` (+ `read_at`).
- `getAdminMessages` supports `status`, `search` (escaped ILIKE), `page`/`pageSize` (default 50), and returns counts + pagination.

## Where to change X

| Change                                 | Files                                                                                                                        |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Add a new admin section                | new `page.tsx` in `app/[locale]/admin/(dashboard)/` + nav item in `(dashboard)/layout.tsx` + action file + manager component |
| Change dashboard metrics/KPIs          | `actions/dashboard.ts` + `components/dashboard/*`                                                                            |
| Change appointment statuses / workflow | `schemas/appointmentsSchema.ts` (`AppointmentStatusEnum`) + `appointmentMutations.ts`                                        |
| Change service form fields             | `schemas/servicesSchema.ts` + `components/services/*` + `action/serviceMutations.ts`                                         |
| Change KB categories                   | `schemas/knowledge.ts` (`KnowledgeCategorySchema`)                                                                           |
| Change message statuses / page size    | `schemas/messagesSchema.ts`                                                                                                  |
| Change admin auth (rate limit, login)  | `actions/auth.ts`                                                                                                            |

## Gotchas & security

- Only **one** admin can exist (DB `idx_profiles_single_admin`); signups must be disabled in Supabase.
- All admin reads/writes re-verify `requireAdmin()` — never trust the proxy alone.
- Service updates revalidate the `"services"` tag + all locale paths so public/frontend, booking, assessment, and chatbot stay in sync.
