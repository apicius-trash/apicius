import { useState } from 'react'
import { ChevronDown, Home, Search, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { AMOUNT_RULE_OPTIONS, describeMapping } from '@/lib/ingredientMappings'
import ProductThumb from '@/components/ProductThumb'

function MappingRow({ mapping, onRemove, onRule }) {
  const [confirm, setConfirm] = useState(false)
  return (
    <li className="flex break-inside-avoid flex-wrap items-center gap-3 border-b border-border py-2">
      {mapping.pantry ? (
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground" aria-hidden="true">
          <Home className="h-4 w-4" />
        </span>
      ) : (
        <ProductThumb src={mapping.product?.image_url} enlargeable label={mapping.product?.title ?? mapping.label} />
      )}
      <div className="min-w-0 flex-[1_1_10rem]">
        <p className="break-words font-medium">{mapping.label}</p>
        <p className="truncate text-xs text-muted-foreground">{describeMapping(mapping)}</p>
        {!mapping.pantry && onRule && (
          <select
            aria-label={`How much ${mapping.label} to buy`}
            className="mt-1.5 h-9 max-w-full rounded-lg border border-input bg-card px-2 text-sm text-foreground"
            value={mapping.amount_rule ?? 'auto'}
            onChange={async (e) => { const m = await onRule([mapping.ingredient_key], e.target.value); if (m) toast.error(m) }}
          >
            {AMOUNT_RULE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        )}
      </div>
      {confirm ? (
        <div className="ml-auto flex items-center gap-1">
          <span className="text-xs text-muted-foreground">Remove?</span>
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setConfirm(false)}>Cancel</Button>
          <Button
            size="sm" variant="destructive" className="h-7 px-2 text-xs"
            onClick={async () => { const m = await onRemove(mapping.ingredient_key); if (m) toast.error(m) }}
          >
            Remove
          </Button>
        </div>
      ) : (
        <Button size="sm" variant="ghost" className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive" onClick={() => setConfirm(true)} aria-label={`Remove the mapping for ${mapping.label}`}>
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      )}
    </li>
  )
}

// "Mapped ingredients" on the Automated ordering tab (rollout phase 4): what the
// household buys at AH for each recipe ingredient it has mapped, and the ones it
// always has at home. Mappings are made from the preview's recipe lines; this list is
// for checking and removing them. Shown only when the household's ah_enabled switch is on.
// Collapsed by default (the list gets long); open, it spans the page in columns (3 wide,
// 2 on a tablet, 1 on a phone) and has a search box.
export default function MappedIngredientsCard({ ingredientMappings }) {
  const { available, mappings, error, remove, setRule } = ingredientMappings
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  if (!available) return null

  const atHome = mappings.filter(m => m.pantry).length
  const q = query.trim().toLowerCase()
  const shown = q
    ? mappings.filter(m => `${m.label ?? ''} ${m.product?.title ?? ''}`.toLowerCase().includes(q))
    : mappings

  return (
    <Card>
      <CardHeader>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="mapped-ingredients-body"
          onClick={() => setOpen(o => !o)}
          className="flex w-full items-center justify-between gap-3 text-left"
        >
          <CardTitle className="text-[22px]">
            Mapped ingredients{mappings.length > 0 ? ` · ${mappings.length}` : ''}
            {atHome > 0 && <span className="ml-2 text-sm font-normal text-muted-foreground">({atHome} always at home)</span>}
          </CardTitle>
          <ChevronDown className={`h-5 w-5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
      </CardHeader>
      {open && (
      <CardContent id="mapped-ingredients-body" className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          What your household buys for a recipe ingredient. Mapped ingredients go on the AH list as that product, in whole packs: worked out from the recipe amount, or 1 per recipe, or 1 for the week.
        </p>
        {error && <p className="text-destructive">{error}</p>}
        {mappings.length === 0 ? (
          <p className="rounded-md border border-dashed border-border py-6 text-center text-muted-foreground">
            Nothing mapped yet. Use Map on a recipe line in this week's preview.
          </p>
        ) : (
          <>
            {mappings.length > 8 && (
              <div className="relative max-w-md">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find an ingredient or product" aria-label="Find a mapped ingredient" className="pl-9" />
              </div>
            )}
            {shown.length === 0 ? (
              <p className="py-4 text-center text-muted-foreground">No mapped ingredient matches “{query.trim()}”.</p>
            ) : (
              <ul className="gap-x-8 sm:columns-2 xl:columns-3">
                {shown.map((m) => <MappingRow key={m.ingredient_key} mapping={m} onRemove={remove} onRule={setRule} />)}
              </ul>
            )}
          </>
        )}
      </CardContent>
      )}
    </Card>
  )
}
