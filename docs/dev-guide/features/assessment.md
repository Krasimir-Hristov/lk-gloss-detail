# Feature — AI Car Assessment (`/assessment`)

## Purpose & user journey

Customer uploads **4 photos** (front, rear, side, interior). Each is validated by vision AI (angle + car consistency + telemetry). Customer then swipes a Tinder-style deck to pick services. Finally a LangGraph analysis computes price/duration and generates a localized report. Photos are **ram-only** and wiped after.

Flow: `front → rear → side → interior → services → analyzing → results` (`WIZARD_STEPS` in `assessmentSchema.ts`).

## File map

| File                                                                                                                                                 | Responsibility                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `src/app/[locale]/assessment/page.tsx`                                                                                                               | Page (metadata + JSON-LD + `<AssessmentWizard/>`)             |
| `src/features/assessment/components/AssessmentWizard.tsx`                                                                                            | Orchestrates steps/transitions                                |
| `…/PhotoUploadStep.tsx`                                                                                                                              | Upload / camera / drag-drop for one angle                     |
| `…/PhotoPreviewPanel.tsx` · `…/DossierAngleGrid.tsx` · `…/AssessmentDossier.tsx` · `…/AngleSilhouetteGuide.tsx`                                      | Preview & angle guide UI                                      |
| `…/ServiceSwipeDeck.tsx` · `…/ServiceSwipeCard.tsx`                                                                                                  | Swipe deck (Framer Motion physics)                            |
| `…/AssessmentAnalyzing.tsx` · `…/AssessmentReport.tsx` · `…/AssessmentResultFallback.tsx` · `…/ProgressIndicator.tsx` · `…/AssessmentHeroHeader.tsx` | Analyzing + report UI                                         |
| `src/features/assessment/stores/assessmentStore.ts`                                                                                                  | Zustand store (photos, services, result) — RAM only           |
| `src/features/assessment/hooks/useAssessment.ts`                                                                                                     | TanStack mutations `useValidatePhoto`, `useAnalyzeAssessment` |
| `src/features/assessment/schemas/assessmentSchema.ts`                                                                                                | Core types/schemas, `WIZARD_STEPS`, `PHOTO_STEPS`             |
| `src/features/assessment/schemas/photoValidationSchema.ts`                                                                                           | validate-photo request/response schemas                       |
| `src/features/assessment/types/assessmentService.ts`                                                                                                 | `fetchAssessmentServices`, `extractVehicleTelemetry`          |
| `src/features/assessment/utils/imageCompressor.ts`                                                                                                   | Client-side canvas resize/compress                            |
| `src/lib/ai/assessmentValidationGraph.ts`                                                                                                            | Vision graph (angle validation)                               |
| `src/lib/ai/assessmentAnalysisGraph.ts`                                                                                                              | Pricing + summary graph                                       |
| `src/lib/ai/assessmentAnalysisPrompts.ts`                                                                                                            | Summary schema + prompt builder                               |
| `src/app/api/assessment/validate-photo/route.ts`                                                                                                     | Rate-limited validation endpoint                              |
| `src/app/api/assessment/analyze/route.ts`                                                                                                            | Rate-limited analysis endpoint                                |

## Data & state flow

1. **Photo intake** — `compressImage()` (1280px, 0.75 JPEG, ≤3 MB, 5 iterations) → base64 in `assessmentStore` (Zustand, RAM).
2. **Validation** — `useValidatePhoto` POSTs base64 + `expectedAngle` to `/api/assessment/validate-photo` → `assessmentValidationGraph` (gemini-2.5-flash; fallback gpt-4o-mini) → `{valid, userMessage, carSize, dirtLevel, carDescription, visualFindings}`.
3. **Telemetry** — `extractVehicleTelemetry()` reduces across valid photos: `carSize` = mode (default `medium`), `dirtLevel` = max severity (default `moderate`), `brand` = first description, `visualFindings` deduped (max 16).
4. **Swipe deck** — `fetchAssessmentServices()` (via `/api/services`) → `ServiceSwipeDeck` → accepted IDs into `assessmentStore.services`.
5. **Analyze** — `useAnalyzeAssessment` POSTs `{acceptedServiceIds, carSize, dirtLevel, brand, visualFindings, locale}` → `assessmentAnalysisGraph`:
   - `fetch_db_pricing` → live `services` rows (active).
   - `deterministic_calculator` → price/duration (see below).
   - `generate_localized_summary` → `{summaryText, diagnostics[], expertVerdict}`.
6. **Report** — `AssessmentReport` renders result then **wipes photos** (`clearPhotos()` on mount). CTA → `/booking?services=…`.

## Pricing rule (fixed business rule)

`calculateAssessmentPricing(carSize, servicesPricing)`:

- `priceMin = Σ price_{carSize}`
- `priceMax = Σ round(price_{carSize} * 1.15)`
- `durationHours = Σ duration_hours` (to 0.1)
- **`dirtLevel` NEVER affects price/duration** — informational only.

## Where to change X

| Change                                   | Files                                                                                          |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Change price calculation / 15% ceiling   | `src/lib/ai/assessmentAnalysisGraph.ts` (`calculateAssessmentPricing`, `PRICE_COLUMN_BY_SIZE`) |
| Add/edit a wizard step (angle)           | `assessmentSchema.ts` (`WIZARD_STEPS`, `PHOTO_STEPS`) + assessment components                  |
| Change validation strictness / findings  | `assessmentValidationGraph.ts` (`SYSTEM_PROMPT`)                                               |
| Change summary prompt / diagnostic count | `assessmentAnalysisPrompts.ts`                                                                 |
| Change compression targets               | `imageCompressor.ts` (defaults `1280`, `0.75`, `3 MB`)                                         |
| Change rate limits                       | `src/lib/rateLimit.ts` (`ASSESSMENT_RATE_LIMIT`) + `src/proxy.ts`                              |
| Change request body limit                | `src/app/api/assessment/validate-photo/route.ts` (`MAX_REQUEST_BODY_BYTES`)                    |

## Gotchas & security

- Photos are never sent to DB/Storage; the report wipes them for privacy.
- The analysis graph fails if any selected service is missing/inactive ("Missing or inactive services").
- validate-photo returns `visualFindings` (max 4, each ≤160 chars); analyze aggregates them (max 16).
