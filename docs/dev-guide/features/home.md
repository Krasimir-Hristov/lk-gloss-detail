# Feature — Home page (`/`)

## Purpose & user journey

The landing page sells the business: hero → services preview → mobile-service pitch → AI valuation → "Why LK" → how-it-works → B2B/fleet → CTA banner → contact. It renders server-side (RSC), fetches live services, and emits `AutomotiveBusiness` + `WebPage` JSON-LD for SEO.

## File map

| File                                                | Responsibility                                                         |
| --------------------------------------------------- | ---------------------------------------------------------------------- |
| `src/app/[locale]/page.tsx`                         | Server page: loads `getPublicServices()`, assembles sections + JSON-LD |
| `src/features/home/index.ts`                        | Barrel exporting all section components                                |
| `src/features/home/HeroSection.tsx`                 | Hero (headline, CTAs)                                                  |
| `src/features/home/ServicesSection.tsx`             | Services grid (receives `services` prop)                               |
| `src/features/home/MobileServiceSection.tsx`        | Mobile-service pitch                                                   |
| `src/features/home/AiValuationSection.tsx`          | AI valuation pitch → `/assessment`                                     |
| `src/features/home/WhyLKSection.tsx`                | USPs                                                                   |
| `src/features/home/HowItWorksSection.tsx`           | 3-step explanation                                                     |
| `src/features/home/B2BSection.tsx`                  | Fleet/B2B → `#contact`                                                 |
| `src/features/home/CtaBanner.tsx`                   | Book-now CTA                                                           |
| `src/features/home/ContactSection.tsx`              | Contact/map/details                                                    |
| `src/features/home/components/RevealSection.tsx`    | Scroll-reveal wrapper (Framer Motion)                                  |
| `src/features/home/components/ServicesFallback.tsx` | Fallback when services fail to load                                    |
| `src/components/shared/JsonLd.tsx`                  | `LocalBusinessJsonLd`, `WebPageJsonLd`, `BreadcrumbJsonLd`             |

## Data & state flow

- `page.tsx` has `export const revalidate = 3600` (ISR) and calls `getPublicServices()` (cached via `unstable_cache`, tag `"services"`).
- Sections are mostly server/presentational; interactive nav is client-side (`Navbar`).
- JSON-LD contact data comes from `src/constants/contact.ts` + `src/constants/site.ts` (`getBaseUrl()`).

## Where to change X

| Change                              | Files                                                      |
| ----------------------------------- | ---------------------------------------------------------- |
| Add/remove a homepage section       | `src/features/home/index.ts` + `src/app/[locale]/page.tsx` |
| Change hero copy/CTA                | `HeroSection.tsx` + `messages/*.json` (`Navigation`, etc.) |
| Change business contact / map       | `src/constants/contact.ts` (+ `ContactSection.tsx`)        |
| Change the business structured data | `src/components/shared/JsonLd.tsx` (`LocalBusinessJsonLd`) |
| Change navigation links             | `src/constants/navigation.ts` (`NAV_LINKS`, `LEGAL_LINKS`) |

## Gotchas

- Nav anchors (`#services`, `#contact`) resolve against the homepage; `Navbar` maps them back to `/` when not on the homepage.
- `JsonLd.safeJsonLd` escapes `</script>` to avoid breaking out of the script tag.
