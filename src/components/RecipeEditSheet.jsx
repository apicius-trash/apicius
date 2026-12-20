import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Loader2, Plus, X } from 'lucide-react'
import { toast } from 'sonner'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { addStep, canonicalGuess, checkRecipeEdit, editFormFrom, ingredientsChanged, keepAmountEstimates, keepWeights, moveStep, removeStep, saveModes, stepsChanged, stepsFormFrom } from '@/lib/recipeEdit'
import { useAuth } from '@/context/AuthContext'
import { useRecipeIngredients } from '@/hooks/useRecipeIngredients'
import { useRecipeStepImages } from '@/hooks/useRecipeStepImages'
import { COURSES } from '../../supabase/functions/_shared/courses.ts'

const SAVE_ERRORS = {
  not_yours: 'Only the person who added this recipe can replace it. Save it as your own copy instead.',
  not_found: 'That recipe is no longer available.',
  'rate limit': 'You can add or copy 20 recipes an hour. Try again a bit later.',
  invalid_name: 'Give the recipe a name under 200 characters.',
  invalid_time: 'Times must be whole minutes, 0 to 1440.',
  invalid_ingredients: 'Check the ingredients: each needs a name, and amounts must be numbers.',
  invalid_steps: 'Check the steps: 1 to 40 steps, each under 1500 characters.',
  not_signed_in: 'Sign in again, then try once more.',
}
const saveError = (msg) => SAVE_ERRORS[Object.keys(SAVE_ERRORS).find(k => String(msg).includes(k))] ?? "Couldn't save. Try again."

// Step (d) of ADR 0015: after the ingredients changed, Gemini re-estimates the nutrition
// (estimate-nutrition). Resolves true when new values were saved.
export async function updateNutrition(recipeId) {
  const id = toast.loading('Updating nutrition for the new ingredients…')
  const { error } = await supabase.functions.invoke('estimate-nutrition', { body: { recipeId } })
  if (error) {
    let message = "Couldn't update the nutrition right now; the old values stay."
    try { message = (await error.context?.json())?.message ?? message } catch { /* keep the default */ }
    toast.error(message, { id })
    return false
  }
  toast.success('Nutrition updated (estimated).', { id })
  return true
}

const box = 'h-10 min-w-0 rounded-lg border border-input bg-card px-2.5 text-[15px] outline-none focus:ring-2 focus:ring-ring'
const emptyRow = () => ({ id: null, name: '', quantity: '', unit: '', preparation: '' })

// Edit a recipe (ADR 0015): the name, the ingredients and their amounts, and the times.
// The uploader replaces the recipe or saves a copy; everyone else saves their own private copy.
// Checked with checkRecipeEdit(), saved with save_recipe_edit(). onSaved(id) opens the result.
export default function RecipeEditSheet({ open, recipe, onClose, onSaved }) {
  const { session } = useAuth()
  const modes = saveModes(recipe, session?.user?.id)
  const canReplace = modes.includes('replace')
  const { ingredients, loading } = useRecipeIngredients(open ? recipe.id : null)
  const stepCount = (recipe?.steps ?? []).length
  const { stepImageUrls, stepPhotoIds, loading: photosLoading } = useRecipeStepImages(open ? (recipe.files_recipe_id ?? recipe.id) : null, stepCount, {
    allowGaps: Boolean(recipe?.source_url || recipe?.edited_at), photoIds: recipe?.step_photo_ids ?? undefined, isCopy: Boolean(recipe?.is_copy),
  })
  const photoUrl = Object.fromEntries(stepPhotoIds.map((id, i) => [id, stepImageUrls[i]]).filter(([id]) => id))
  const [form, setForm] = useState(() => ({ ...editFormFrom(recipe, []), steps: stepsFormFrom(recipe?.steps, []) }))
  const [course, setCourse] = useState(recipe?.course ?? '')
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (open && !loading && !photosLoading) {
      setForm({ ...editFormFrom(recipe, ingredients), steps: stepsFormFrom(recipe?.steps, stepPhotoIds) })
      setCourse(recipe?.course ?? ''); setErrors({})
    }
  }, [open, loading, photosLoading, recipe, ingredients, stepPhotoIds])

  const set = (patch) => setForm(f => ({ ...f, ...patch }))
  const setRow = (i, patch) => setForm(f => ({ ...f, ingredients: f.ingredients.map((r, j) => (j === i ? { ...r, ...patch } : r)) }))
  const move = (i, d) => setForm(f => {
    const rows = [...f.ingredients]
    const j = i + d
    if (j < 0 || j >= rows.length) return f
    ;[rows[i], rows[j]] = [rows[j], rows[i]]
    return { ...f, ingredients: rows }
  })
  const remove = (i) => setForm(f => ({ ...f, ingredients: f.ingredients.filter((_, j) => j !== i) }))
  const add = () => setForm(f => ({ ...f, ingredients: [...f.ingredients, emptyRow()] }))

  const setStepText = (i, text) => setForm(f => ({ ...f, steps: f.steps.map((st, j) => (j === i ? { ...st, text } : st)) }))
  const stepsDirty = stepsChanged(recipe?.steps, form.steps)

  async function save(e, mode = canReplace ? 'replace' : 'copy') {
    e.preventDefault()
    const check = checkRecipeEdit(form)
    setErrors(check.errors)
    if (!check.ok) return
    const v = check.value
    const before = Object.fromEntries((ingredients ?? []).map(i => [i.id, i]))
    // Steps are sent only when something about them changed (text, order or which photo goes where).
    const sendSteps = stepsChanged(recipe.steps, v.steps) || v.steps.some((st, i) => (st.photo ?? null) !== (stepPhotoIds[i] ?? null))
    setBusy(true)
    const { data: savedId, error } = await supabase.rpc('save_recipe_edit', {
      p_mode: mode,
      p_recipe: recipe.id,
      p_name: v.name,
      p_prep: v.prep_time_minutes,
      p_cook: v.cook_time_minutes,
      ...(sendSteps ? { p_steps: v.steps.map(st => ({ text: st.text, photo: st.photo })) } : {}),
      p_ingredients: keepAmountEstimates(keepWeights(v.ingredients, ingredients), ingredients).map(i => ({
        ...i,
        // Unchanged names keep the shopping name parse-recipe chose (the server keeps it);
        // new or renamed ones get a tidy guess.
        canonical_name: before[i.id]?.name === i.name ? null : canonicalGuess(i.name),
      })),
    })
    if (error) { setBusy(false); toast.error(saveError(error.message)); return }
    // The course is saved on its own (ADR 0018); on a copy it goes to the copy.
    // A copy starts without the course, so it is set whenever there is one.
    if (mode === 'copy' ? course !== '' : (recipe.course ?? '') !== course) {
      const { error: courseError } = await supabase.rpc('set_recipe_course', { p_recipe: savedId ?? recipe.id, p_course: course || null })
      if (courseError) toast.error("The recipe is saved, but its course couldn't be changed.")
    }
    setBusy(false)
    toast.success(mode === 'copy' ? 'Saved as your own copy. Only you and your household see it.' : 'Recipe saved.')
    onSaved(savedId ?? recipe.id, ingredientsChanged(ingredients, v.ingredients))
  }

  return (
    <Sheet open={open} onOpenChange={(o) => { if (!o && !busy) onClose() }}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-xl">
        <SheetHeader>
          <SheetTitle>Edit recipe</SheetTitle>
          <SheetDescription>
            {canReplace
              ? 'Change the name, the ingredients and amounts, the times, or the steps. Replace the recipe for everyone, or save your own copy.'
              : 'Change the name, the ingredients and amounts, the times, or the steps. Saving makes your own copy; the original stays as it is. Only you and your household see your copy, unless you share it.'}
          </SheetDescription>
        </SheetHeader>
        <form onSubmit={save} className="flex flex-col gap-5 px-4 pb-6">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Name
            <input value={form.name} onChange={e => set({ name: e.target.value })} className={`${box} h-11 text-base`} />
            {errors.name && <span className="text-sm font-normal text-destructive">{errors.name}</span>}
          </label>

          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Course
            <select value={course} onChange={e => setCourse(e.target.value)} className={`${box} h-11 text-base`}>
              <option value="">Not set</option>
              {COURSES.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </label>

          <div className="flex flex-wrap gap-4">
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Prep (minutes)
              <input inputMode="numeric" value={form.prep} onChange={e => set({ prep: e.target.value })} className={`${box} w-28`} />
              {errors.prep && <span className="text-sm font-normal text-destructive">{errors.prep}</span>}
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-medium">
              Cook (minutes)
              <input inputMode="numeric" value={form.cook} onChange={e => set({ cook: e.target.value })} className={`${box} w-28`} />
              {errors.cook && <span className="text-sm font-normal text-destructive">{errors.cook}</span>}
            </label>
          </div>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Ingredients</legend>
            <p className="text-[13px] text-muted-foreground">Amount, unit, ingredient, and an optional note (like “chopped”). Leave the amount empty for “to taste”.</p>
            {form.ingredients.map((row, i) => (
              <div key={row.id ?? `new-${i}`} className="flex flex-col gap-1 rounded-xl border border-border p-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <input aria-label={`Amount, ingredient ${i + 1}`} placeholder="2" value={row.quantity} onChange={e => setRow(i, { quantity: e.target.value })} className={`${box} w-16`} />
                  <input aria-label={`Unit, ingredient ${i + 1}`} placeholder="g" value={row.unit} onChange={e => setRow(i, { unit: e.target.value })} className={`${box} w-20`} />
                  <input aria-label={`Ingredient ${i + 1}`} placeholder="Ingredient" value={row.name} onChange={e => setRow(i, { name: e.target.value })} className={`${box} flex-[1_1_140px]`} />
                  <input aria-label={`Note, ingredient ${i + 1}`} placeholder="Note" value={row.preparation} onChange={e => setRow(i, { preparation: e.target.value })} className={`${box} flex-[1_1_110px]`} />
                  <span className="flex">
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ingredient ${i + 1} up`} className="flex h-10 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === form.ingredients.length - 1} aria-label={`Move ingredient ${i + 1} down`} className="flex h-10 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                    <button type="button" onClick={() => remove(i)} aria-label={`Remove ingredient ${i + 1}`} className="flex h-10 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-destructive"><X className="h-4 w-4" /></button>
                  </span>
                </div>
                {errors.rows?.[i] && <span className="text-sm text-destructive">{errors.rows[i]}</span>}
              </div>
            ))}
            {errors.ingredients && <span className="text-sm text-destructive">{errors.ingredients}</span>}
            <Button type="button" variant="outline" onClick={add} className="self-start rounded-full"><Plus className="h-4 w-4" /> Add ingredient</Button>
          </fieldset>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm font-medium">Steps</legend>
            <p className="text-[13px] text-muted-foreground">A step&apos;s photo moves with it and goes when you remove the step. Empty steps are dropped.</p>
            {form.steps.map((st, i) => (
              <div key={st.key} className="flex flex-col gap-1 rounded-xl border border-border p-2">
                <div className="flex items-start gap-1.5">
                  <span className="mt-2.5 w-6 shrink-0 text-center text-sm font-semibold text-muted-foreground">{i + 1}</span>
                  <textarea aria-label={`Step ${i + 1}`} rows={3} value={st.text} onChange={e => setStepText(i, e.target.value)}
                    className="min-h-[5rem] min-w-0 flex-1 rounded-lg border border-input bg-card px-2.5 py-2 text-[15px] outline-none focus:ring-2 focus:ring-ring" />
                  {st.photo && photoUrl[st.photo] && <img src={photoUrl[st.photo]} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" />}
                  <span className="flex flex-col">
                    <button type="button" onClick={() => set({ steps: moveStep(form.steps, i, i - 1) })} disabled={i === 0} aria-label={`Move step ${i + 1} up`} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
                    <button type="button" onClick={() => set({ steps: moveStep(form.steps, i, i + 1) })} disabled={i === form.steps.length - 1} aria-label={`Move step ${i + 1} down`} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
                    <button type="button" onClick={() => set({ steps: removeStep(form.steps, i) })} aria-label={`Remove step ${i + 1}`} className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-destructive"><X className="h-4 w-4" /></button>
                  </span>
                </div>
                {errors.stepRows?.[i] && <span className="text-sm text-destructive">{errors.stepRows[i]}</span>}
                <button type="button" onClick={() => set({ steps: addStep(form.steps, i) })} className="self-start text-[13px] font-medium text-muted-foreground hover:text-foreground">+ Add a step below</button>
              </div>
            ))}
            {errors.steps && <span className="text-sm text-destructive">{errors.steps}</span>}
            {form.steps.length === 0 && <Button type="button" variant="outline" onClick={() => set({ steps: addStep(form.steps) })} className="self-start rounded-full"><Plus className="h-4 w-4" /> Add step</Button>}
          </fieldset>

          {canReplace && stepsDirty && <p className="text-[13px] text-muted-foreground">Replacing the recipe with changed steps deletes its saved swap options (vegetarian, vegan); they are suggested again when someone asks.</p>}
          <p className="text-[13px] text-muted-foreground">When the ingredients change, the nutrition is estimated again from the new list. An admin Reparse reads the original again and replaces your edits.</p>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy || loading || photosLoading} className="h-11 rounded-full px-6 font-semibold">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />} {canReplace ? 'Replace recipe' : 'Save my copy'}
            </Button>
            {canReplace && (
              <Button type="button" variant="outline" disabled={busy || loading} onClick={(e) => save(e, 'copy')} className="h-11 rounded-full px-5 font-semibold">
                Save as a copy
              </Button>
            )}
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose} className="h-11 rounded-full px-5">Cancel</Button>
          </div>
        </form>
      </SheetContent>
    </Sheet>
  )
}
