import { useEffect, useMemo, useState } from 'react'
import { Clock } from 'lucide-react'
import { prepPlan, dishesToShow, fromRecipes } from '@/lib/cookPlan'
import { toggleRecipe, pruneFilter } from '@/lib/shoppingFilter'
import { checkGuests } from '@/lib/menus'
import { cookSteps, timelineFor, timelineRows, toggleTick, tickProgress, tickIds, dishGuests, guestMap } from '@/lib/cookPage'
import { formatTemperatureText } from '@/lib/units'

// "Cook this menu" (docs/adr/0033): one prep list for every recipe, a timeline back from a serving time, then each
// recipe's steps with tick boxes. Used in the app and on the menu link page. It only draws: the planning is in
// src/lib/cookPlan.js and src/lib/cookPage.js. Ticks and times stay in this browser (localStorage), nothing is sent.
//
// recipes: [{ id, name, course, servings, prep_time_minutes, cook_time_minutes, ingredients, steps, note }] in menu order,
// swaps already applied. prefs: unit preferences ({ volume_unit, mass_unit, temperature_unit }).

function useSaved(storageKey, initial, override) {
  const [value, setValue] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
      return saved && typeof saved === 'object' ? { ...initial, ...saved, ...override } : { ...initial, ...override }
    } catch { return { ...initial, ...override } }
  })
  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(value)) } catch { /* private mode: nothing is kept */ }
  }, [storageKey, value])
  return [value, setValue]
}

const chip = 'flex h-9 items-center rounded-full border px-3.5 text-sm font-semibold transition-colors'
const chipOn = 'border-secondary bg-secondary text-secondary-foreground'
const chipOff = 'border-input bg-card text-foreground hover:bg-accent'

function Check({ id, ticked, onToggle, children }) {
  const on = ticked.includes(id)
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-xl px-2 py-2 hover:bg-accent/50">
      <input type="checkbox" checked={on} onChange={() => onToggle(id)} className="mt-1 h-5 w-5 shrink-0 accent-[var(--primary)]" />
      <span className={`min-w-0 text-[15px] leading-snug ${on ? 'text-muted-foreground line-through' : ''}`}>{children}</span>
    </label>
  )
}

function Section({ title, progress, children }) {
  return (
    <section className="flex flex-col gap-2" aria-label={title}>
      <h2 className="text-xl font-bold">
        {title}
        {progress && progress.total > 0 && <span className="ml-2 text-sm font-medium text-muted-foreground">{progress.done} / {progress.total}</span>}
      </h2>
      {children}
    </section>
  )
}

function LineText({ line }) {
  return (
    <>
      <span className="font-semibold">{[line.amountText, line.name].filter(Boolean).join(' ')}</span>
      {line.preparation ? `, ${line.preparation}` : ''}
      {fromRecipes(line.from) && <span className="text-muted-foreground"> {fromRecipes(line.from)}</span>}
      {line.from.length > 1 && (
        <span className="block text-xs text-muted-foreground">{line.from.map(f => [f.recipeName, f.amountText].filter(Boolean).join(' ')).join(', ')}</span>
      )}
    </>
  )
}

// `startGuests` (optional) starts the guest count there instead of where it was left, e.g. from the link's address.
// `bare` leaves out the page padding when the plan sits inside another page (the link page's shell).
// `onOpenRecipe(recipeId)` adds an "Open recipe" button to each recipe's steps (the household's page only; the link page has none).
export default function CookPlan({ menuName, guests, startGuests = null, recipes, prefs, storageKey, top, bare = false, onOpenRecipe = null }) {
  const [saved, setSaved] = useSaved(storageKey, { guests: String(guests), serve: '', courses: {}, ticked: [], dishGuests: {} },
    startGuests ? { guests: String(startGuests) } : undefined)
  const check = checkGuests(saved.guests)
  const guestCount = check.ok ? check.guests : guests
  const perDish = useMemo(() => guestMap(recipes, saved.dishGuests, guestCount), [recipes, saved.dishGuests, guestCount])
  const [pickedDishes, setPickedDishes] = useState([])   // dishes the prep and measure-out lists are filtered to; none = all
  const pickedIds = useMemo(() => pruneFilter(pickedDishes, recipes.map(r => r.id)), [pickedDishes, recipes])
  const plan = useMemo(() => prepPlan(dishesToShow(recipes, pickedIds), perDish, prefs), [recipes, pickedIds, perDish, prefs])
  const timeline = useMemo(() => timelineFor(recipes, saved.serve, saved.courses), [recipes, saved.serve, saved.courses])
  const { rows, unscheduled } = timelineRows(timeline)
  const courses = [...new Set(recipes.map(r => r.course).filter(Boolean))]
  const update = (patch) => setSaved(s => ({ ...s, ...patch }))
  const setDish = (id, text) => setSaved(s => ({ ...s, dishGuests: { ...s.dishGuests, [id]: text } }))
  const toggle = (id) => setSaved(s => ({ ...s, ticked: toggleTick(s.ticked, id) }))

  return (
    <div className={bare ? 'flex flex-col gap-6' : 'mx-auto flex max-w-[900px] flex-col gap-6 px-4 py-8 lg:px-6 lg:py-12'}>
      <div className="flex flex-col gap-2">
        {top}
        <h1 className="text-3xl font-bold leading-tight tracking-[-0.02em]">Cook {menuName}</h1>
        <p className="text-sm text-muted-foreground">
          One plan for every recipe on the menu: prep it all at once, then cook. Your ticks and times stay on this device.
        </p>
      </div>

      <div className="flex flex-col gap-4 rounded-[18px] border border-border bg-card p-5">
        <div className="flex flex-wrap gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cook-guests" className="text-sm font-medium">{recipes.length > 1 ? 'Serves (every dish)' : 'Serves'}</label>
            <input id="cook-guests" inputMode="numeric" value={saved.guests} onChange={e => update({ guests: e.target.value })}
              className="h-11 w-24 rounded-xl border border-input bg-background px-3 text-base outline-none focus:ring-2 focus:ring-ring" />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cook-serve" className="text-sm font-medium">Food on the table at (optional)</label>
            <input id="cook-serve" type="time" value={saved.serve} onChange={e => update({ serve: e.target.value })}
              className="h-11 w-36 rounded-xl border border-input bg-background px-3 text-base outline-none focus:ring-2 focus:ring-ring" />
          </div>
        </div>
        {!check.ok && <p className="text-xs text-destructive">{check.message} Showing {guestCount} for now.</p>}
        {saved.serve && courses.length > 1 && (
          <details>
            <summary className="cursor-pointer text-sm font-semibold text-primary-text">Serve a course at a different time</summary>
            <div className="mt-3 flex flex-wrap gap-3">
              {courses.map(c => (
                <div key={c} className="flex flex-col gap-1">
                  <label htmlFor={`cook-course-${c}`} className="text-xs text-muted-foreground">{c}</label>
                  <input id={`cook-course-${c}`} type="time" value={saved.courses[c] ?? ''}
                    onChange={e => update({ courses: { ...saved.courses, [c]: e.target.value } })}
                    className="h-10 w-32 rounded-xl border border-input bg-background px-2 text-sm" />
                </div>
              ))}
            </div>
          </details>
        )}
      </div>

      {recipes.length > 1 && (
        <Section title="Servings per dish">
          <div className="flex flex-col gap-2 rounded-[18px] border border-border bg-card p-4">
            {recipes.map(r => {
              const typed = saved.dishGuests?.[r.id]
              const bad = typed !== undefined && typed !== '' && !checkGuests(typed).ok
              return (
                <div key={r.id} className="flex items-center gap-3">
                  <label htmlFor={`cook-dish-${r.id}`} className="min-w-0 flex-1 truncate text-[15px]">{r.name}</label>
                  <input id={`cook-dish-${r.id}`} inputMode="numeric" value={typed ?? String(dishGuests(r, {}, guestCount))}
                    onChange={e => setDish(r.id, e.target.value)}
                    onBlur={() => { if (typed === '' || bad) setSaved(s => { const { [r.id]: _gone, ...rest } = s.dishGuests ?? {}; return { ...s, dishGuests: rest } }) }}
                    aria-invalid={bad || undefined}
                    className={`h-10 w-20 rounded-xl border bg-background px-2 text-center text-base outline-none focus:ring-2 focus:ring-ring ${bad ? 'border-destructive' : 'border-input'}`} />
                </div>
              )
            })}
            <p className="text-xs text-muted-foreground">
              A dish starts at its number on the menu, or at Serves above. Change one here for this cooking; it stays on this device.
            </p>
          </div>
        </Section>
      )}

      {rows.length > 0 && (
        <Section title="Timeline">
          <ol className="flex flex-col gap-1 rounded-[18px] border border-border bg-card p-4">
            {rows.map((r, i) => (
              <li key={i} className="flex items-baseline gap-3 text-[15px]">
                <span className="flex w-20 shrink-0 items-center gap-1 font-semibold tabular-nums"><Clock className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />{r.at}</span>
                <span>{r.text}{r.dayBefore ? ' (the day before)' : ''}</span>
              </li>
            ))}
          </ol>
          <p className="text-xs text-muted-foreground">
            Worked out from each recipe&apos;s own prep and cook times, so it is an estimate. Ovens, hobs and pans are not checked.
            {unscheduled.length > 0 && ` No cooking time: ${unscheduled.join(', ')}.`}
          </p>
        </Section>
      )}

      {recipes.length > 1 && (
        <div role="group" aria-label="Show ingredients for" className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-muted-foreground">Ingredients for</span>
          <button type="button" aria-pressed={pickedIds.length === 0} onClick={() => setPickedDishes([])}
            className={`${chip} ${pickedIds.length === 0 ? chipOn : chipOff}`}>
            All dishes
          </button>
          {recipes.map(r => {
            const on = pickedIds.includes(r.id)
            return (
              <button key={r.id} type="button" aria-pressed={on} onClick={() => setPickedDishes(toggleRecipe(pickedIds, r.id))}
                className={`${chip} max-w-[14rem] truncate ${on ? chipOn : chipOff}`}>
                {r.name}
              </button>
            )
          })}
        </div>
      )}

      <Section title="Prep list" progress={tickProgress(saved.ticked, plan.prep.map(tickIds.prep))}>
        {plan.prep.length === 0 ? (
          <p className="text-sm text-muted-foreground">None of these recipes has prep notes (like &ldquo;finely diced&rdquo;), so the steps below cover it.</p>
        ) : plan.prep.map(line => (
          <Check key={tickIds.prep(line)} id={tickIds.prep(line)} ticked={saved.ticked} onToggle={toggle}><LineText line={line} /></Check>
        ))}
      </Section>

      {plan.measure.length > 0 && (
        <Section title="Measure out" progress={tickProgress(saved.ticked, plan.measure.map(tickIds.measure))}>
          {plan.measure.map(line => (
            <Check key={tickIds.measure(line)} id={tickIds.measure(line)} ticked={saved.ticked} onToggle={toggle}><LineText line={line} /></Check>
          ))}
        </Section>
      )}

      <Section title="Cooking steps">
        {recipes.map((r, i) => {
          const steps = cookSteps(r, perDish[r.id], prefs)
          const progress = tickProgress(saved.ticked, steps.map((_, n) => tickIds.step(r.id, n)))
          return (
            <details key={r.id} open={i === 0} className="rounded-[18px] border border-border bg-card p-4">
              <summary className="cursor-pointer text-[17px] font-bold">
                {r.name}
                {r.course && <span className="ml-2 text-xs font-medium text-muted-foreground">{r.course}</span>}
                {progress.total > 0 && <span className="ml-2 text-xs font-medium text-muted-foreground">{progress.done} / {progress.total}</span>}
              </summary>
              {onOpenRecipe && (
                <button type="button" onClick={() => onOpenRecipe(r.id)}
                  className="mt-2 text-sm font-semibold text-primary-text underline underline-offset-2">
                  Open recipe
                </button>
              )}
              {r.note && <p className="mt-1 text-xs text-muted-foreground">Cooked as: {r.note}</p>}
              <div className="mt-2 flex flex-col">
                {steps.length === 0 ? <p className="text-sm text-muted-foreground">This recipe has no steps.</p> : steps.map((step, n) => (
                  <Check key={n} id={tickIds.step(r.id, n)} ticked={saved.ticked} onToggle={toggle}>
                    {formatTemperatureText(step, prefs?.temperature_unit)}
                  </Check>
                ))}
              </div>
            </details>
          )
        })}
      </Section>
    </div>
  )
}
