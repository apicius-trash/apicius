import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ChefHat, ChevronLeft } from 'lucide-react'
import { useSharedMenu, useSharedMenuCook } from '@/hooks/useSharedMenu'
import CookPlan from '@/components/CookPlan'
import { segment } from '@/components/ScaleControls'
import { RecipeView, JoinForm, PublicShell, PublicLoading, PublicUnavailable, PublicError } from '@/pages/SharedRecipe'
import { checkGuests, groupMenuByCourse } from '@/lib/menus'
import { sharedTimes, unitPrefsFor, unitSystemFor } from '@/lib/shareLink'

// The public page for a menu link (docs/adr/0031): /m/:token is the menu, /m/:token/:n is recipe number n on it,
// /m/:token/cook is the plan for cooking all of it (docs/adr/0033).
// Read-only, no login, no name of the sharer. The visitor can change "Serves N"; it is kept in the address (?guests=)
// so it follows them into the recipes, and nothing is saved.
export default function SharedMenu() {
  const { token, n } = useParams()
  if (n === 'cook') return <MenuCookPage token={token} />
  const item = n === undefined ? null : /^\d{1,3}$/.test(n) ? Number(n) : -1
  return item === null ? <MenuPage token={token} /> : <MenuRecipePage token={token} item={item} />
}

function useGuests(fallback) {
  const [params, setParams] = useSearchParams()
  const asked = checkGuests(params.get('guests'))
  const guests = asked.ok ? asked.guests : fallback
  const set = (value) => setParams(value === fallback ? {} : { guests: String(value) }, { replace: true })
  return [guests, set]
}

function MenuPage({ token }) {
  const { state, menu, sharedBy, daysLeft } = useSharedMenu(token)
  return (
    <PublicShell label="Shared menu">
      {state === 'loading' && <PublicLoading what="menu" />}
      {state === 'unavailable' && <PublicUnavailable />}
      {state === 'error' && <PublicError what="menu" />}
      {state === 'ok' && <MenuView token={token} menu={menu} sharedBy={sharedBy} daysLeft={daysLeft} />}
    </PublicShell>
  )
}

function MenuView({ token, menu, sharedBy, daysLeft }) {
  const [guests, setGuests] = useGuests(menu.guests ?? 4)
  const [draft, setDraft] = useState(null) // what the visitor is typing, before it is a valid number
  const typed = draft ?? String(guests)
  const check = checkGuests(typed)
  const groups = groupMenuByCourse(menu.items.map(i => ({ ...i, position: i.n })))
  const query = guests === (menu.guests ?? 4) ? '' : `?guests=${guests}`

  function change(value) {
    setDraft(value)
    const next = checkGuests(value)
    if (next.ok) setGuests(next.guests)
  }

  return (
    <article className="flex flex-col gap-6">
      <div>
        <h1 className="text-[28px] font-bold leading-tight">{menu.name}</h1>
        {menu.note && <p className="mt-2 whitespace-pre-line text-sm">{menu.note}</p>}
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-[18px] border border-border bg-card p-4">
        <label htmlFor="menu-serves" className="text-sm font-medium">Serves</label>
        <input
          id="menu-serves"
          inputMode="numeric"
          value={typed}
          onChange={e => change(e.target.value)}
          onBlur={() => setDraft(null)}
          className="h-11 w-24 rounded-xl border border-input bg-background px-3 text-base outline-none focus:ring-2 focus:ring-ring"
        />
        <span className={`text-sm ${check.ok ? 'text-muted-foreground' : 'text-destructive'}`}>
          {check.ok ? 'Open a recipe to see it scaled to this many.' : check.message}
        </span>
      </div>

      <Link to={`/m/${token}/cook${query}`} className="inline-flex h-11 items-center justify-center gap-2 self-start rounded-full border border-input bg-card px-5 text-sm font-semibold hover:bg-accent">
        <ChefHat className="h-4 w-4" aria-hidden="true" /> Cook this menu
      </Link>

      <div className="flex flex-col gap-6">
        {groups.map(group => (
          <section key={group.course} aria-label={group.course} className="flex flex-col gap-2">
            <h2 className="text-lg font-bold">{group.course}</h2>
            <ul className="flex flex-col gap-3">
              {group.entries.map(item => {
                const times = sharedTimes(item.prep_time_minutes, item.cook_time_minutes)
                return (
                  <li key={item.n}>
                    <Link to={`/m/${token}/${item.n}${query}`} className="flex items-center gap-3 overflow-hidden rounded-[18px] border border-border bg-card transition-colors hover:bg-accent">
                      {item.cover_url
                        ? <img src={item.cover_url} alt="" className="h-24 w-24 shrink-0 object-cover" referrerPolicy="no-referrer" />
                        : <div className="h-24 w-24 shrink-0 bg-muted" aria-hidden="true" />}
                      <span className="flex min-w-0 flex-col gap-1 py-2 pr-4">
                        <span className="text-[17px] font-bold leading-snug">{item.name}</span>
                        {times && <span className="text-sm text-muted-foreground">{times}</span>}
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>

      <JoinForm token={token} sharedBy={sharedBy} />
      <p className="text-xs text-muted-foreground">
        This link works for {daysLeft} more {daysLeft === 1 ? 'day' : 'days'}.
      </p>
    </article>
  )
}

function MenuRecipePage({ token, item }) {
  const { state, menu, recipe, servings, sharedBy, daysLeft } = useSharedMenu(token, item)
  return (
    <PublicShell label="Shared menu">
      {state === 'loading' && <PublicLoading what="recipe" />}
      {(state === 'unavailable' || (state === 'ok' && !recipe)) && <PublicUnavailable />}
      {state === 'error' && <PublicError what="recipe" />}
      {state === 'ok' && recipe && <MenuRecipe token={token} menu={menu} recipe={recipe} servings={servings} sharedBy={sharedBy} daysLeft={daysLeft} />}
    </PublicShell>
  )
}

// A dish starts at its own number of servings on the menu (`servings`), else the menu's; a number the visitor chose on the
// menu page (?guests=) applies to every dish.
function MenuRecipe({ token, menu, recipe, servings, sharedBy, daysLeft }) {
  const [params] = useSearchParams()
  const asked = checkGuests(params.get('guests'))
  const [guests] = useGuests(servings ?? menu.guests ?? null)
  const back = `/m/${token}${asked.ok ? `?guests=${asked.guests}` : ''}`
  return (
    <div className="flex flex-col gap-4">
      <Link to={back} className="inline-flex items-center gap-1 self-start text-sm font-semibold text-primary-text underline underline-offset-2">
        <ChevronLeft className="h-4 w-4" aria-hidden="true" /> {menu.name}
      </Link>
      <RecipeView recipe={recipe} daysLeft={daysLeft} token={token} servings={guests} sharedBy={sharedBy} />
    </div>
  )
}

// /m/:token/cook: the plan for cooking the whole menu, with the menu's swaps applied. Units start from the browser
// language and can be switched; the ticks and times stay in this browser.
function MenuCookPage({ token }) {
  const { state, menu, recipes, sharedBy, daysLeft } = useSharedMenuCook(token)
  return (
    <PublicShell label="Shared menu">
      {state === 'loading' && <PublicLoading what="menu" />}
      {(state === 'unavailable' || (state === 'ok' && recipes.length === 0)) && <PublicUnavailable />}
      {state === 'error' && <PublicError what="menu" />}
      {state === 'ok' && recipes.length > 0 && <MenuCook token={token} menu={menu} recipes={recipes} sharedBy={sharedBy} daysLeft={daysLeft} />}
    </PublicShell>
  )
}

function MenuCook({ token, menu, recipes, sharedBy, daysLeft }) {
  const [params] = useSearchParams()
  const asked = checkGuests(params.get('guests'))
  const [system, setSystem] = useState(() => unitSystemFor(typeof navigator === 'undefined' ? undefined : navigator.language))
  const prefs = useMemo(() => unitPrefsFor(system), [system])
  const back = (
    <Link to={`/m/${token}${asked.ok ? `?guests=${asked.guests}` : ''}`} className="inline-flex items-center gap-1 self-start text-sm font-semibold text-primary-text underline underline-offset-2">
      <ChevronLeft className="h-4 w-4" aria-hidden="true" /> {menu.name}
    </Link>
  )
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {back}
        <div className="flex items-center gap-1 rounded-full border border-input bg-card p-0.5" role="group" aria-label="Units">
          <button type="button" aria-pressed={system === 'us'} className={segment(system === 'us')} onClick={() => setSystem('us')}>US · °F</button>
          <button type="button" aria-pressed={system === 'metric'} className={segment(system === 'metric')} onClick={() => setSystem('metric')}>Metric · °C</button>
        </div>
      </div>
      <CookPlan bare menuName={menu.name} guests={menu.guests ?? 4} startGuests={asked.ok ? asked.guests : null}
        recipes={recipes} prefs={prefs} storageKey={`apicius-cook-link-${token.slice(0, 16)}`} />
      <JoinForm token={token} sharedBy={sharedBy} />
      <p className="text-xs text-muted-foreground">This link works for {daysLeft} more {daysLeft === 1 ? 'day' : 'days'}.</p>
    </div>
  )
}
