import { Link } from 'react-router-dom'
import { Loader2, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useMenuList } from '@/hooks/useMenus'
import { menuSubtitle } from '@/lib/menuUi'

// Menus (docs/adr/0031): the household's named menus. Opening one edits it, shares it by link or adds it to the shopping list.
export default function Menus() {
  const { menus, loading, error } = useMenuList()
  return (
    <div className="mx-auto flex max-w-[900px] flex-col gap-6 px-4 py-8 lg:px-6 lg:py-12">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-2">
          <Link to="/recipes" className="text-sm font-semibold text-primary-text underline underline-offset-2">← Recipes</Link>
          <h1 className="text-4xl font-bold leading-tight tracking-[-0.02em]">Menus</h1>
          <p className="max-w-[560px] text-sm text-muted-foreground">
            A menu is a list of recipes for a dinner or an event. You and your household can edit it, share it with a link,
            or add all of it to the shopping list.
          </p>
        </div>
        <Button asChild className="h-11 rounded-full px-5 font-semibold">
          <Link to="/menus/new"><Plus className="h-4 w-4" /> New menu</Link>
        </Button>
      </div>

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading menus…</p>
      ) : error ? (
        <p className="text-sm text-destructive" role="alert">{error}</p>
      ) : menus.length === 0 ? (
        <div className="rounded-[18px] border border-dashed border-input bg-card px-6 py-10 text-center text-sm text-muted-foreground">
          No menus yet. Make one for your next dinner party.
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {menus.map(m => (
            <li key={m.id}>
              <Link to={`/menus/${m.id}`} className="flex flex-col gap-1 rounded-[18px] border border-border bg-card p-5 transition-colors hover:bg-accent">
                <span className="text-lg font-bold">{m.name}</span>
                <span className="text-sm text-muted-foreground">{menuSubtitle(m.count, m.guests)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
