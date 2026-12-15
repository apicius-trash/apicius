import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, FileText, Loader2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { savedWhenText, weekRecipeLabel } from '@/lib/weekRecipes'
import { useSwapsById } from '@/hooks/useRecipeSwaps'

// "This week's recipes" on the Recipes tab (1 Dec 2026): the household's saved set, each with
// the servings and swap it was shopped for. Opening one shows it swapped and scaled.
export default function WeekRecipes({ week, onOpen }) {
  const { rows, loading, error, remove } = week
  if (loading) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading this week&apos;s recipes…</p>
  if (error) return <p className="text-sm text-destructive">{error}</p>
  if (!rows.length) {
    return (
      <div className="rounded-[18px] border border-dashed border-input bg-card px-6 py-10 text-center text-sm text-muted-foreground">
        Nothing saved for this week yet. Recipes are saved when your list is sent to AH, or with{' '}
        <Link to="/shopping" className="font-semibold text-primary-text underline underline-offset-2">Save as this week&apos;s recipes</Link> on the Shopping tab.
      </div>
    )
  }
  const latest = rows.reduce((a, b) => (a.saved_at > b.saved_at ? a : b))
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{savedWhenText(latest.saved_at, latest.source)}</p>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map(r => <WeekRecipeCard key={r.recipe_id} row={r} onOpen={onOpen} onRemove={remove} />)}
      </ul>
    </div>
  )
}

function WeekRecipeCard({ row, onOpen, onRemove }) {
  const swapRow = useSwapsById([row.swap_id])[row.swap_id] ?? null
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const name = row.recipe.name ?? row.recipe.filename
  async function removeIt() {
    setBusy(true)
    const message = await onRemove(row.recipe_id)
    setBusy(false)
    if (message) toast.error(message)
  }
  return (
    <li className="flex flex-col overflow-hidden rounded-[18px] border border-border bg-card">
      <button type="button" onClick={() => onOpen(row)} className="flex flex-col text-left hover:opacity-90">
        <span className="aspect-[4/3] w-full overflow-hidden bg-muted">
          {row.coverUrl
            ? <img src={row.coverUrl} alt="" className="h-full w-full object-cover" />
            : <span className="flex h-full w-full items-center justify-center"><FileText className="h-8 w-8 text-muted-foreground" aria-hidden="true" /></span>}
        </span>
        <span className="flex flex-col gap-1 p-4 pb-2">
          <span className="text-lg font-bold leading-tight">{name}</span>
          <span className="text-sm text-muted-foreground">{weekRecipeLabel(row, row.recipe, swapRow)}</span>
        </span>
      </button>
      <div className="mt-auto flex justify-end px-3 pb-3">
        {confirm ? (
          <div className="flex items-center gap-1">
            <span className="text-xs text-muted-foreground">Remove from this week?</span>
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={busy} onClick={() => setConfirm(false)}>Cancel</Button>
            <Button size="sm" className="h-7 px-2 text-xs" disabled={busy} onClick={removeIt}>
              {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />} Remove
            </Button>
          </div>
        ) : (
          <Button size="sm" variant="ghost" className="h-8 px-2 text-xs text-muted-foreground" onClick={() => setConfirm(true)} aria-label={`Remove ${name} from this week's recipes`}>
            <X className="h-3.5 w-3.5" /> Cooked / remove
          </Button>
        )}
      </div>
    </li>
  )
}
