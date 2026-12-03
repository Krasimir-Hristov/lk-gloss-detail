# Feature — Contact

## Purpose & user journey

Public contact form (name, email, phone, message) writes a row to `contact_submissions`; the business owner reads it in the admin **Messages Inbox** and calls/WhatsApps with one click. **No email is sent** — there is no email provider.

## File map

| File                                               | Responsibility                                                                                           |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `src/features/contact/components/ContactForm.tsx`  | React Hook Form + Zod form                                                                               |
| `src/features/contact/schemas/contactSchema.ts`    | `ContactFormSchema` (name, email, phone, message lengths)                                                |
| `src/features/contact/index.ts`                    | Barrel → `ContactForm`                                                                                   |
| `src/actions/contact.ts`                           | `submitContact()` Server Action (validate → rate limit → insert into `contact_submissions` → revalidate) |
| `src/app/api/contact/route.ts`                     | Legacy/alternative `POST /api/contact` (calls `submitContact`)                                           |
| `src/constants/contact.ts`                         | `CONTACT_INFO` (email, phone, WhatsApp)                                                                  |
| `src/components/shared/WhatsAppFloatingButton.tsx` | Floating WhatsApp `wa.me` button                                                                         |
| `src/features/home/ContactSection.tsx`             | Contact details + map on the homepage                                                                    |

## Data & state flow

`ContactForm` → `submitContact(data)` → `ContactFormSchema.safeParse` → IP rate limit (`3 / 5 min`) → `contact_submissions.insert(...)` → `revalidatePath` admin pages → return `{success}`.

## Where to change X

| Change                                         | Files                                                                      |
| ---------------------------------------------- | -------------------------------------------------------------------------- |
| Change email / phone / WhatsApp                | `src/constants/contact.ts` (+ `messages/*.json` where shown)               |
| Add/remove a form field                        | `contactSchema.ts` + `ContactForm.tsx` + `src/actions/contact.ts` (insert) |
| Change contact rate limit                      | `src/actions/contact.ts` (`CONTACT_ACTION_RATE_LIMIT`) / `route.ts`        |
| Change the contact/map section on the homepage | `src/features/home/ContactSection.tsx`                                     |

## Gotchas

- Both a Server Action **and** an API route exist for contact; they share the same rate-limit logic and both insert to `contact_submissions`.
- New submissions default to `status = 'unread'`; the admin sidebar "unread" badge reads this.
