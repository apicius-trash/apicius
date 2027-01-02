// Looks up and stores the history of the dish behind recipes (docs/adr/0039). Used by parse-recipe for a new recipe and
// by backfill-dish-history for older ones. The rules and checks are in dishHistory.ts.
//
// Google gets recipe names, then the text of a Wikipedia article. Wikipedia gets an article title, from our server,
// one request at a time. Nothing about a person is sent, and logs hold counts only.

import {
  articleUrl, dishPrompt, historyDish, historyPrompt, originPassage, parseDishes, parseHistory, readArticle,
  type Article, type Dish, type DishHistory, type DishItem,
} from './dishHistory.ts'

// Knowing which dish a name stands for needs the stronger model; Flash-Lite when Google is busy.
const MODELS = [
  { id: 'gemini-3.8-flash', thinkingLevel: 'low' },
  { id: 'gemini-3.5-flash-lite', thinkingLevel: 'minimal' },
]
const GEMINI_TIMEOUT_MS = 30_000
const WIKIPEDIA_TIMEOUT_MS = 10_000
// Wikipedia asks every app to say who it is.
const USER_AGENT = 'Apicius/1.0 (https://apicius-trash.vercel.app; recipe app, dish histories)'

type Options = { apiKey: string | undefined; deadline: number }
// deno-lint-ignore no-explicit-any
type Db = any

function jsonPart(text: string): string {
  const start = text.search(/[[{]/)
  const end = Math.max(text.lastIndexOf(']'), text.lastIndexOf('}'))
  return start >= 0 && end > start ? text.slice(start, end + 1) : text
}

const timeout = (ms: number, deadline: number) => AbortSignal.timeout(Math.max(1, Math.min(ms, deadline - Date.now())))

/** The first answer `use` accepts (not undefined). `answered` says whether Gemini replied at all. */
async function askGemini<T>(prompt: string, use: (reply: unknown) => T | undefined, { apiKey, deadline }: Options): Promise<{ value?: T; answered: boolean }> {
  let answered = false
  if (!apiKey) return { answered }
  for (const model of MODELS) {
    if (Date.now() >= deadline) break
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model.id}:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: timeout(GEMINI_TIMEOUT_MS, deadline),
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { response_mime_type: 'application/json', temperature: 0.2, thinkingConfig: { thinkingLevel: model.thinkingLevel } },
        }),
      })
      if (!res.ok) {
        await res.body?.cancel()
        console.warn(`dish history: Gemini ${model.id} status ${res.status}`)
        continue
      }
      const data = await res.json()
      const text = (data?.candidates?.[0]?.content?.parts ?? [])
        .filter((p: { text?: unknown; thought?: boolean }) => typeof p?.text === 'string' && !p.thought)
        .map((p: { text: string }) => p.text).join('')
      answered = true
      const value = use(JSON.parse(jsonPart(text)))
      if (value !== undefined) return { value, answered }
    } catch (err) {
      console.warn(`dish history: Gemini ${model.id} failed (${(err as Error)?.name})`)
    }
  }
  return { answered }
}

/** The article, null when Wikipedia has no usable one, undefined when it could not be reached. */
async function fetchArticle(title: string, deadline: number): Promise<Article | null | undefined> {
  try {
    const res = await fetch(articleUrl(title), {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: timeout(WIKIPEDIA_TIMEOUT_MS, deadline),
    })
    if (!res.ok) {
      await res.body?.cancel()
      console.warn(`dish history: Wikipedia status ${res.status}`)
      return undefined
    }
    const data = await res.json()
    return data?.error ? undefined : readArticle(data)
  } catch (err) {
    console.warn(`dish history: Wikipedia failed (${(err as Error)?.name})`)
    return undefined
  }
}

/** The history another recipe already has for this article and region. */
async function storedHistory(db: Db, title: string, region: string): Promise<DishHistory | null> {
  const { data } = await db.from('recipes').select('dish_history')
    .eq('dish_history->>title', title).eq('dish_history->>region', region).limit(1)
  return data?.[0]?.dish_history ?? null
}

/** The history of one dish, null when there is none to tell, undefined when the lookup failed and should run again. */
async function findHistory(db: Db, wanted: Dish, opts: Options): Promise<DishHistory | null | undefined> {
  const region = wanted.region ?? ''
  const known = await storedHistory(db, wanted.article, region)
  if (known) return known
  let article = await fetchArticle(wanted.article, opts.deadline)
  // Gemini may name a page that does not exist ("Bulgarian lentil soup"); the dish's own name often does.
  if (article === null && wanted.dish.toLowerCase() !== wanted.article.toLowerCase()) article = await fetchArticle(wanted.dish, opts.deadline)
  if (!article) return article
  // Wikipedia may send "Tacos" on to "Taco".
  const same = article.title === wanted.article ? null : await storedHistory(db, article.title, region)
  if (same) return same
  const passage = originPassage(article.text)
  const { value, answered } = await askGemini(historyPrompt(wanted, passage), (reply) => {
    const text = parseHistory(reply, passage)
    return text ? { text, dish: historyDish(wanted, reply) } : text
  }, opts)
  if (value) return { ...value, title: article.title, url: article.url, region }
  // Nothing to tell, or both models wrote something the checks refuse: leave it empty.
  return value === null || answered ? null : undefined
}

/** Looks up these recipes' dishes and stores what it finds. Returns how many recipes are done, with or without a history. */
export async function addDishHistories(db: Db, items: DishItem[], opts: Options): Promise<{ checked: number; found: number }> {
  const result = { checked: 0, found: 0 }
  const { value: dishes } = await askGemini(dishPrompt(items), (reply) => {
    const parsed = parseDishes(reply, items)
    return Object.keys(parsed).length > 0 ? parsed : undefined
  }, opts)
  if (!dishes) return result
  for (const item of items) {
    if (!(item.id in dishes)) continue
    const dish = dishes[item.id]
    if (dish && Date.now() >= opts.deadline) break
    const history = dish ? await findHistory(db, dish, opts) : null
    if (history === undefined) continue
    // Only if the recipe still has the name that was sent. Finding nothing leaves an earlier history in place.
    const { data: saved, error } = await db.from('recipes')
      .update({ ...(history ? { dish_history: history } : {}), dish_history_checked_at: new Date().toISOString() })
      .eq('id', item.id).eq('name', item.name).select('id')
    if (error) { console.error('dish history: update failed', error.message); continue }
    if (!saved?.length) continue
    result.checked++
    if (history) result.found++
  }
  return result
}
