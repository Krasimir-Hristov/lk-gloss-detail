# Feature — Booking (`/booking`)

## Purpose & user journey

Customer books a full-day appointment in a 4-step wizard (client info + GDPR → services → date → summary). Writes go through a **Server Action → Postgres RPC** (race-safe, one active booking per date). On success a signed receipt cookie lets the success page show contact details only to the real booker.

## File map

| File                                                                                                  | Responsibility                                                                                          |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `src/app/[locale]/booking/page.tsx`                                                                   | Page → `<BookingWizard/>`                                                                               |
| `src/app/[locale]/booking/success/page.tsx`                                                           | Success page (verifies receipt cookie, shows email/phone)                                               |
| `src/features/booking/components/BookingWizard.tsx`                                                   | 4-step orchestrator                                                                                     |
| `…/StepClientInfo.tsx` · `…/StepServices.tsx` · `…/StepDatePicker.tsx` · `…/StepSummary.tsx`          | The 4 steps                                                                                             |
| `…/SummarySections.tsx` · `…/BookingProgress.tsx` · `…/BookingDossier.tsx` · `…/BookingErrorCard.tsx` | Summary/UI helpers                                                                                      |
| `src/features/booking/stores/bookingStore.ts`                                                         | Zustand store (form state, preselection, submit state)                                                  |
| `src/features/booking/schemas/bookingSchema.ts`                                                       | Zod schemas (`BookingClientInfo`, `BookingServices`, `BookingDate`, `CreateBookingAction`, error codes) |
| `src/features/booking/types/bookingService.ts`                                                        | `fetchBookingServices()` (via `/api/services`)                                                          |
| `src/actions/booking.ts`                                                                              | `createBooking()` + `getUnavailableDates()` Server Actions                                              |
| `src/lib/booking/receiptCookie.ts`                                                                    | HMAC receipt cookie create/verify                                                                       |

## Data & state flow

1. **Step 1 — Client info** (name/email/phone/car + GDPR consent; `gdprAccepted` must be `true`).
2. **Step 2 — Services** (`fetchBookingServices()`); pre-selects `?services=id1,id2` from the assessment report (`setPreselectedServices`).
3. **Step 3 — Date** (`react-day-picker`/`Calendar`); disables unavailable dates from `getUnavailableDates()`.
4. **Step 4 — Summary & submit** → `createBooking(data)`.

`createBooking()`:

- Zod-validate `CreateBookingActionSchema` → reject past Berlin date → rate limit (`BOOKING_RATE_LIMIT`) → dedupe service IDs → call `create_booking` RPC (service role) → map RPC errors → set signed `lk_booking_receipt` cookie → `revalidatePath` admin/booking pages.

`getUnavailableDates()` returns merged `appointments.booking_date` (`status != 'cancelled'`, `>= today`) + `blocked_dates.blocked_date`.

## Race-safety

- `appointments` has a **partial unique index** on `booking_date WHERE status <> 'cancelled'`; the RPC catches `unique_violation` → `DATE_TAKEN`.
- `create_booking` RPC also guards: past-date (`PAST_DATE`), active-service validation (`INVALID_SERVICES`), blocked-date (`DATE_BLOCKED`).

## Where to change X

| Change                                  | Files                                                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Add/remove a form field                 | `src/features/booking/schemas/bookingSchema.ts` + `StepClientInfo.tsx`/`StepSummary.tsx` + `messages/*.json` |
| Change success behavior / contact shown | `src/app/[locale]/booking/success/page.tsx`                                                                  |
| Change booking rate limit               | `src/lib/rateLimit.ts` (`BOOKING_RATE_LIMIT`) + `src/actions/booking.ts`                                     |
| Change receipt cookie TTL / secret      | `src/lib/booking/receiptCookie.ts` (`BOOKING_RECEIPT_TTL_SECONDS`, secret source)                            |
| Change which dates are disabled         | `getUnavailableDates()` in `src/actions/booking.ts` + `StepDatePicker.tsx`                                   |
| Change booking DB logic                 | `supabase/migrations/*` → `create_booking` RPC                                                               |

## Gotchas & security

- Public `INSERT` on `appointments`/`appointment_services` was **removed** (RLS); the only write path is the `create_booking` RPC via service role.
- New bookings are created with status `pending` (not `confirmed`), so admin can approve.
- Cancelled dates are re-freeable (partial unique index ignores `cancelled`).
- The success page refuses to show PII unless the signed receipt cookie matches the `id` query param.
