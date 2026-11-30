---
name: lk-lessons
description: Compact curated lessons learned from CodeRabbit PR reviews and security audits for LK Gloss & Detail, plus strict self-maintenance rules for the Orchestrator (max 250 lines). ALWAYS load BEFORE coding in a new phase/chat, BEFORE opening a PR (Security Agent Pre-PR Gate), and AFTER resolving CodeRabbit findings.
---

# LK Gloss & Detail — Дестилирани Уроци (Institutional Memory)

## Протокол за Поддръжка (Задължителен за Оркестратора във всеки нов чат)

1. **Кога се обновява:** Веднага след приключване на всяко CodeRabbit PR ревю (след като потребителят е одобрил решенията точка по точка).
2. **Как се записва (Context Engineering):**
   - **НИКОГА** не копирай сурови коментари или дълги обяснения от CodeRabbit.
   - Дестилирай всеки повтаряем урок в **1 стегнат ред**: `- **[Област]** Не прави X -> Прави Y *(защо)*`.
   - Еднократни дребни печатни грешки **не** се записват.
3. **Твърд бюджет (<= 250 реда общо):**
   - Ако файлът наближи 250 реда, Оркестраторът го **компресира**: слива сходни правила и прехвърля механично проверимите правила директно в `scripts/verifyArchitecture.mjs`, `eslint.config.mjs` или Vitest тестове.
4. **Използване при нова фаза / нов чат:**
   - Оркестраторът включва в брийфа на всеки от 4-те worktree агента да прочете `AGENTS.md` и този файл преди писане на код.
   - `Security Agent` минава всички редове по-долу като **Pre-PR Gate** върху обединения diff преди отваряне на PR към CodeRabbit.

---

## Активни Уроци (Curated Checklist)

### Next.js 16 & CI

- **[Typecheck]** Не пускай само `tsc --noEmit` -> винаги `next typegen && tsc --noEmit` _(генерира `.next/types` при чист checkout/CI)_.
- **[API Timeouts]** За API route handlers с външни AI заявки задавай `export const maxDuration = 60;` и `timeout` на LLM клиента _(предотвратява Vercel serverless timeout)_.
- **[Error Statuses]** В API route handlers не хвърляй `ZodError` към `500` -> хващай `ZodError` / невалиден JSON и връщай HTTP `400` _(чисти клиентски грешки без шум в сървърните логове)_.
- **[Proxy IP Trust]** Не чети клиентския най-ляв `x-forwarded-for` -> ползвай Vercel edge хедъри или `TRUSTED_PROXY_COUNT` отдясно наляво; при неразрешим IP в production reject-ни (429 `IP_UNRESOLVED`), не споделяй общ `"unknown"` bucket _(спира spoofing и DoS-звезда)_.
- **[Shared Client IP Helper]** Всички `rateLimit` извиквания (proxy, API routes, Server Actions) да ползват споделения `resolveClientIp(headers)`, никога суров `x-forwarded-for` _(пази споделения кеш и спира brute-force)_.
- **[Rate Limit Capacity]** При пълен in-memory store не трий живи броячи -> първо изчиствай изтеклите, иначе отказвай нови ключове _(предотвратява DoS bypass)_.
- **[Bounded Key Space]** Не вкарвай суров `pathname` за произволни подпътища в rate-limit ключа -> ключирай само известни нормализирани маршрути _(спира DoS запълване на 5000-слотовия кеш)_.
- **[Bounded Body Parsing]** Не викай суров `request.json()` на upload route -> чети потока с byte limit преди `JSON.parse` с HTTP `413` _(пази паметта при chunked streaming атаки)_.

### Архитектура & Граници

- **[Path Canonicalization]** Забрани `..` traversal вътре в `@/` алиаси _(затваря path-traversal между модули)_.
- **[File Size]** Спазвай лимита от 300 реда за `.ts`, `.tsx` и `.css` файлове в `src/` _(поддържа модулност и четливост)_.
- **[Server Data Fetching]** Не дублирай `fetch` заявки в `useEffect`, когато вече има TanStack Query ключ -> споделяй един `queryKey` _(елиминира двойни HTTP заявки)_.
- **[UI Telemetry & Refetch]** Не показвай fallback default стойности като засечена телеметрия и не индексирай списъци по числов индекс при refetch -> ползвай реални флагове и стабилно ID _(гарантира коректни UI данни)_.
- **[Effect Ordering]** Когато компонент синхронизира Zustand store и вика completion callback, декларирай reconciliation `useEffect` преди completion `useEffect` и пази с `isSuccess` _(предотвратява stale store reads и блокиране при празен каталог)_.
- **[Tailwind v4 Canonical Classes]** Ползвай каноничния Tailwind v4 синтаксис (`border-white/6`, `wrap-break-word`, `min-h-60`, `aspect-video`, `z-60`, `w-md`) вместо legacy/bracket форми (`border-white/[0.06]`, `break-words`, `min-h-[240px]`) _(0 IDE warnings и по-чист CSS)_.
- **[Dropdown Escape Focus]** При затваряне на dropdown/popover с `Escape` връщай фокуса към бутона-тригер чрез `ref`, без да местиш фокуса при клик извън менюто _(WCAG keyboard accessibility)_.
- **[Client-Server Schema Bounds]** При изпращане на история/масиви от клиента прилагай същите Contract-First лимити (`MAX_*`) като в сървърната Zod схема _(предотвратява повтарящи се HTTP 400 при дълги отговори)_.
- **[Form Validation Feedback]** Всеки schema лимит (`min`/`max`) да има custom Zod message + next-intl ключ и да се рендира до полето _(иначе ограничението мълчаливо прекъсва формата без обратна връзка)_.
- **[Async Abort Ownership]** В `fetch`/stream клиенти проверявай `controller.signal.aborted || abortRef.current !== controller` преди мутация на UI/fallback, включително след `.catch()` на `response.json()` _(спира отменени заявки да замърсяват ново състояние)_.
- **[Streaming Empty Detection]** Отчитай стриймван текст като валиден само при `accumulated.trim().length > 0` (без да trim-ваш отделните чанкове) _(избягва празни балончета от whitespace-only потоци, пазейки форматирането)_.
- **[Locale-Aware Client Routing]** За навигация в `src/` ползвай само `useRouter` от `@/i18n/routing` (никога `next/navigation` за `.push`/`.replace` към вътрешни пътища) _(предотвратява 307 redirect към `defaultLocale`)_.
- **[Animated Exit Control Locks]** При `AnimatePresence` и преход към успех блокирай контролите и submit handler-а чрез `isSubmitting || completedId !== null`, не само `isSubmitting` _(спира повторно изпращане по време на exit анимацията)_.
- **[TS AST ScriptKind Inference]** При `ts.createSourceFile(fileName, source, ...)` за смесени `.ts`/`.tsx` файлове не форсирай `ScriptKind.TSX` _(иначе `<T>` type assertions в `.ts` маскират следващите AST възли)_.

### Multi-Agent & Worktrees

- **[Swarm Model Pinning]** Не използвай сляпо `invoke_subagent` с `inherit` за 4-те агента -> използвай `swarm action: "add"` с точните IDs от `AGENTS.md` (напр. `claude-opus-5-5-medium` за Security) и принтирай `swarm action: "status"` _(гарантира реален крос-моделен одит и спазване на ролевите квоти)_.
- **[Ownership Globs]** Не допускай припокриващи се пътища между 4-те агента -> всяка зона е непресичаща се _(гарантира 0 merge конфликти)_.
- **[Worktree Sync]** Не разчитай само на `merge --ff-only` -> следвай 3-стъпковата Zero-Data-Loss процедура и верифицирай SHA на 4-те клона _(0 загубени файлове)_.
- **[Post-Review Gate]** Дестилирай `lk-lessons` + пусни Risk-Based Security Delta одит (при код/SQL/скриптове) **преди** финалния `pnpm verify` и `push` _(атомарен проверен PR)_.

### AI & Бизнес Логика (LK Gloss & Detail)

- **[Pricing Source of Truth]** Никога не променяй цената по `dirtLevel` -> цената се изчислява строго от `carSize` × активните записи в `services` (`.eq("active", true)`) _(динамични цени от админ панела; `dirtLevel` е само информативен)_.
- **[Vision Input Safety]** Никога не приемай суров `z.string()` за `imageBase64` -> валидирай `data:image/(jpeg|jpg|png|webp);base64,...` regex + максимален размер _(предотвратява SSRF и DoS през OpenRouter)_.
- **[Structured Output]** Не парсвай LLM JSON с ръчен `JSON.parse` -> използвай `.withStructuredOutput(ZodSchema)` с `safeParse` и централизиран `aiModelsConfig` Primary + Fallback _(надеждност и контрол на разходите)_.
- **[Atomic Multi-Table Mutations]** Не прави отделни `UPDATE`/`DELETE`/`INSERT` заявки при редактиране на свързани таблици -> ползвай атомарен PostgreSQL RPC (`SET search_path = ''`) _(предотвратява загуба на релации при частична грешка)_.
- **[Pending Form Locks & Upload Hit Areas]** Заключвай всички inputs/mode табове при `isSubmitting` и не слагай overlay `<input type="file">` върху бутон за изтриване _(спира race condition при конфликт и кликове)_.
- **[Server Pagination & Preserving Upserts]** Филтрирай и страницирай admin таблици на сървъра (над 1000-row лимита) и ползвай `ignoreDuplicates: true` / стабилни seed IDs с embeddings преди запис _(пази сървърни данни и броячи)_.
- **[PostgREST Pagination & Escaping]** При сървърна пагинация добавяй вторичен уникален `.order("id")`, обработвай `PGRST103` извън обхват и escape-вай `\_`/`\%` вместо подмяна с интервал _(стабилни страници и точен email search)_.
- **[Query Cache & Async Filters]** Ползвай `@tanstack/react-query` (`useQuery` + `invalidateQueries`) вместо ръчни ref-ове след `await` и инвалидирай кеша при конфликтни грешки (`DATE_BLOCKED`/`DATE_TAKEN`) _(без stale табове или остарели дати)_.
- **[Read Fallback vs DB Persistence]** Не записвай display fallback (напр. немски от `getLocalizedText`) обратно в БД за липсващи локали при `UPDATE` -> извличай само реално записаните ключове и прилагай fallback само при визуализация _(пази целостта на преводите при добавяне на нови езици)_.
- **[Prompt XML Cross-Tag Sanitization]** При XML граници в LLM промпти санитизирай всички гранични тагове във всеки динамичен блок и пази по точно 1 двойка тагове _(затваря cross-tag prompt injection)_.
