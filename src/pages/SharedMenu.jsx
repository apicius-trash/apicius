import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { useSharedMenu } from '@/hooks/useSharedMenu'
import { RecipeView, PublicShell, PublicLoading, PublicUnavailable, PublicError } from '@/pages/SharedRecipe'
import { checkGuests, groupMenuByCourse } from '@/lib/menus'
import { sharedTimes } from '@/lib/shareLink'

// The public page for a menu link (docs/adr/0031): /m/:token is the menu, /m/:token/:n is recipe number n on it.
// Read-only, no login, no name of the sharer. The visitor can change "Serves N"; it is kept in the address (?guests=)
// so it follows them into the recipes, and nothing is saved.
export default function SharedMenu() {
  const { token, n } = useParams()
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
  const { state, menu, daysLeft } = useSharedMenu(token)
  return (
    <PublicShell label="Shared menu">
      {state === 'loading' && <PublicLoading what="menu" />}
      {state === 'unavailable' && <PublicUnavailable />}
      {state === 'error' && <PublicError what="menu" />}
      {state === 'ok' && <MenuView token={token} menu={menu} daysLeft={daysLeft} />}
    </PublicShell>
  )
}

function MenuView({ token, menu, daysLeft }) {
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

      <p className="text-xs text-muted-foreground">
        This link works for {daysLeft} more {daysLeft === 1 ? 'day' : 'days'}.
      </p>
    </article>
  )
}

function MenuRecipePage({ token, item }) {
  const { state, menu, recipe, daysLeft } = useSharedMenu(token, item)
  return (
    <PublicShell label="Shared menu">
      {state === 'loading' && <PublicLoading what="recipe" />}
      {(state === 'unavailable' || (state === 'ok' && !recipe)) && <PublicUnavailable />}
      {state === 'error' && <PublicError what="recipe" />}
      {state === 'ok' && recipe && <MenuRecipe token={token} menu={menu} recipe={recipe} daysLeft={daysLeft} />}
    </PublicShell>
  )
}

function MenuRecipe({ token, menu, recipe, daysLeft }) {
  const [guests] = useGuests(menu.guests ?? null)
  const back = `/m/${token}${guests && guests !== menu.guests ? `?guests=${guests}` : ''}`
  return (
    <div className="flex flex-col gap-4">
      <Link to={back} className="inline-flex items-center gap-1 self-start text-sm font-semibold text-primary-text underline underline-offset-2">
        <ChevronLeft className="h-4 w-4" aria-hidden="true" /> {menu.name}
      </Link>
      <RecipeView recipe={recipe} daysLeft={daysLeft} token={token} servings={guests} />
    </div>
  )
}
