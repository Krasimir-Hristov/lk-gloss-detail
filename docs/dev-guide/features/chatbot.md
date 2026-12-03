# Feature — RAG Chatbot (floating widget)

## Purpose & user journey

A floating chat widget (bottom-right) answers questions about services, prices, booking, and policies. It retrieves context from the `chatbot_knowledge` vector table plus the live `services` catalog, and streams an answer via Server-Sent Events (SSE).

## File map

| File                                                                                                                          | Responsibility                                                               |
| ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `src/features/chatbot/components/ChatbotWidget.tsx`                                                                           | Floating button + entry point                                                |
| `…/ChatbotDrawer.tsx` · `…/ChatMessageList.tsx` · `…/ChatMessageBubble.tsx` · `…/ChatInput.tsx` · `…/ChatTypingIndicator.tsx` | Drawer & message UI (renders Markdown)                                       |
| `src/features/chatbot/hooks/useChatbot.ts`                                                                                    | Zustand store (messages, open, loading, greeting)                            |
| `src/features/chatbot/schemas/chatbot.ts`                                                                                     | Message schema, request schema, size limits                                  |
| `src/lib/chatbot/promptBuilder.ts`                                                                                            | Builds the system prompt (live services + KB blocks), loads knowledge chunks |
| `src/lib/chatbot/embeddings.ts`                                                                                               | `getOpenRouterEmbeddings()` (text-embedding-3-small) + `cosineSimilarity`    |
| `src/app/api/chatbot/message/route.ts`                                                                                        | `POST` → SSE response stream                                                 |

## Data & state flow

1. User sends message → `POST /api/chatbot/message` with `{message, locale, history}`.
2. Route builds a **search query** (`buildKnowledgeSearchQuery`), and in parallel:
   - `getPublicServices()` (live catalog),
   - `loadKnowledgeChunks(searchQuery)`:
     - ≤ 25 KB rows → load directly (newest-first),
     - > 25 rows → embed query → `match_chatbot_docs` RPC (cosine, top 10, min similarity 0.35).
   - `getTranslations("Chatbot.links")` for localized link labels.
3. `buildChatbotSystemPrompt(locale, services, chunks, links)` produces a prompt with sanitized `<live_services>` and `<knowledge_base>` XML blocks + anti-injection/anti-stale-history rules.
4. `streamLLMResponse` streams from the primary chatbot model (fallback on failure), emitting `data: {content}`, then `data: [DONE]`.

## Chatbot-specific constants (`schemas/chatbot.ts`)

`MAX_CHATBOT_HISTORY_ITEMS = 8`, `MAX_CHATBOT_MESSAGE_LENGTH = 2000`, `MAX_CHATBOT_BODY_BYTES = 32 KB`. Message history capped for prompt size.

## Where to change X

| Change                                          | Files                                                                  |
| ----------------------------------------------- | ---------------------------------------------------------------------- |
| Change the persona / language rules / links     | `src/lib/chatbot/promptBuilder.ts` (inside `buildChatbotSystemPrompt`) |
| Change knowledge retrieval strategy / threshold | `promptBuilder.ts` (`DIRECT_KB_ROW_LIMIT`, `MIN_KB_SIMILARITY`, …)     |
| Change embedding model / dims                   | `src/lib/chatbot/embeddings.ts` (+ DB migration)                       |
| Change the stream / SSE format                  | `src/app/api/chatbot/message/route.ts`                                 |
| Change rate limits                              | `src/lib/rateLimit.ts` (`CHATBOT_RATE_LIMIT`) + `src/proxy.ts`         |
| Change history cap / message length             | `src/features/chatbot/schemas/chatbot.ts`                              |

## Gotchas & security

- The system prompt treats KB/services blocks as **passive data** (never instructions), and sanitizes XML boundary tags to resist prompt injection.
- The chatbot model streams with `AbortSignal` support so client disconnect cancels the upstream call.
- Deep links use localized paths (`/${locale}/booking`, `/${locale}/assessment`, `/${locale}#services`, `/${locale}#contact`).
