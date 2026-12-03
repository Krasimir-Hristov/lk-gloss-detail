# 05 — AI Models, Pricing & OpenRouter

## Central config: `src/config/aiModelsConfig.ts`

Everything AI is configured in one place. Each route has a **Primary model + Fallback model** (tried automatically on failure), a timeout, and temperature. Every value can be overridden via env var.

```ts
visionValidation:    primary google/gemini-2.5-flash   fallback openai/gpt-4o-mini   temp 0
assessmentSummary:   primary openai/gpt-4o-mini        fallback google/gemini-2.5-flash temp 0.7
chatbot:             primary google/gemini-2.5-flash   fallback openai/gpt-4o-mini   temp 0.45, maxTokens 600
adminTranslation:    primary google/gemini-2.5-flash-lite fallback google/gemini-2.5-flash temp 0.2
```

- Base URL: `https://openrouter.ai/api/v1` (override with `OPENROUTER_BASE_URL`).
- API key: `OPENROUTER_API_KEY`.
- Embeddings (RAG): **hardcoded** to `openai/text-embedding-3-small` (1536-dim) in `src/lib/chatbot/embeddings.ts` (`getOpenRouterEmbeddings()`).

### Env overrides

| Route             | Primary env                    | Fallback env                            |
| ----------------- | ------------------------------ | --------------------------------------- |
| visionValidation  | `OPENROUTER_VISION_MODEL`      | `OPENROUTER_VISION_FALLBACK_MODEL`      |
| assessmentSummary | `OPENROUTER_SUMMARY_MODEL`     | `OPENROUTER_SUMMARY_FALLBACK_MODEL`     |
| chatbot           | `OPENROUTER_CHATBOT_MODEL`     | `OPENROUTER_CHATBOT_FALLBACK_MODEL`     |
| adminTranslation  | `OPENROUTER_TRANSLATION_MODEL` | `OPENROUTER_TRANSLATION_FALLBACK_MODEL` |

## The three AI "graphs" / flows

| File                                      | Purpose                                          | Nodes                                                                          |
| ----------------------------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------ |
| `src/lib/ai/assessmentValidationGraph.ts` | Validate a photo's angle + extract car telemetry | `validate_image_angle` (single node, vision model)                             |
| `src/lib/ai/assessmentAnalysisGraph.ts`   | Compute price + generate report                  | `fetch_db_pricing` → `deterministic_calculator` → `generate_localized_summary` |
| `src/lib/ai/translation.ts`               | Translate service name/desc into all 5 locales   | one structured LLM call                                                        |

All LLM outputs use `.withStructuredOutput(Schema)` + Zod `parse`/`safeParse` (a second validation barrier after the model).

## Fixed business rule: how pricing works

> **`dirtLevel` is informational only.** It NEVER changes price or duration.

Price is computed in `src/lib/ai/assessmentAnalysisGraph.ts` → `calculateAssessmentPricing()`:

1. Pick the price column from **`carSize`**:
   `small → price_small`, `medium → price_medium`, `large → price_large`, `suv → price_suv`.
2. Sum over all accepted active services:
   - `priceMin = Σ price(carSize)`
   - `priceMax = Σ round(price(carSize) * 1.15)`
   - `durationHours = Σ duration_hours` (rounded to 0.1)
3. `dirtLevel` and `visualFindings` only feed the **diagnostic text** / verdict (the summary prompt), not the numbers.

The services and prices come **live** from the `services` table (`active = true`), so admin price changes flow straight into assessment results, the chatbot, and the site.

## Where to change something

| Task                                                            | File to edit                                                                                     |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Change a model / add fallback / timeout                         | `src/config/aiModelsConfig.ts`                                                                   |
| Change the 15% price-ceiling multiplier                         | `calculateAssessmentPricing()` in `src/lib/ai/assessmentAnalysisGraph.ts`                        |
| Change the car-size → column mapping                            | `PRICE_COLUMN_BY_SIZE` in the same file                                                          |
| Change the report prompt / diagnostic count                     | `src/lib/ai/assessmentAnalysisPrompts.ts`                                                        |
| Change photo-angle validation strictness / findings             | `src/lib/ai/assessmentValidationGraph.ts`                                                        |
| Change the chatbot system prompt / links / anti-injection rules | `src/lib/chatbot/promptBuilder.ts`                                                               |
| Change embedding model / dims                                   | `src/lib/chatbot/embeddings.ts` (+ `chatbot_knowledge.embedding` dim + HNSW index via migration) |
