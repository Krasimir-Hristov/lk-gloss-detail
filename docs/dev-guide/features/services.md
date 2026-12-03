# Feature — Services catalog

## Purpose & user journey

The **services** catalog is the single pricing source. Admin manages it in `/admin/services` (see [`admin.md`](admin.md)); the public site, booking, assessment, and chatbot all read the same `services` table.

## File map

| File                                                 | Responsibility                                                                               |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `src/features/services/actions/getPublicServices.ts` | `getPublicServices()` — returns active services (Zod-validated), cached 1h, tag `"services"` |
| `src/app/api/services/route.ts`                      | `GET` route returning active services (fallback to service client)                           |
| `src/lib/iconMap.ts`                                 | `SERVICE_ICON_MAP` + `getIcon()` (Lucide icons by name, default `Sparkles`)                  |
| `src/features/home/ServicesSection.tsx`              | Renders the services grid on the homepage                                                    |
| `src/features/home/components/ServicesFallback.tsx`  | Static fallback if the DB fetch fails                                                        |
| `src/features/booking/types/bookingService.ts`       | `fetchBookingServices()` for the booking wizard                                              |
| `src/features/assessment/types/assessmentService.ts` | `fetchAssessmentServices()` for the swipe deck                                               |

## Data model (per row)

`id` (uuid) · `name` (JSONB, localized) · `short_description` (JSONB) · `icon` · `image_url` · `category` · `price_small/medium/large/suv` (EUR) · `duration_hours` · `active` · `sort_order`.

Only `active = true` rows are served publicly, ordered by `sort_order`.

## Data & state flow

```
services table (active=true)
  ├─ getPublicServices()  → homepage ServicesSection
  ├─ GET /api/services    → booking Steps + assessment swipe deck
  └─ analysis graph fetch_db_pricing → pricing by carSize
```

## Where to change X

| Change                                     | Files                                                                                |
| ------------------------------------------ | ------------------------------------------------------------------------------------ |
| Add/edit a service, price, category, image | `/admin/services` (DB via `serviceMutations.ts`) — see [`admin.md`](admin.md)        |
| Change which icons are available           | `src/lib/iconMap.ts`                                                                 |
| Change the public cache TTL / tag          | `getPublicServices.ts` (`unstable_cache` → `revalidate: 3600`, `tags: ["services"]`) |
| Change how services look on the homepage   | `src/features/home/ServicesSection.tsx`                                              |

## Gotchas

- `name`/`short_description` may be stored as a JSON string or an object — `getLocalizedText()` / `getExactLocalizedText()` (in `src/features/admin/types/servicesTypes.ts`) defensively handle both.
- Cache invalidation on service mutations is done via `revalidateTag("services")` + `revalidatePath` for each locale (see `serviceMutations.ts` → `revalidateServicePaths()`).
