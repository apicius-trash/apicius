import { Link, useNavigate, useParams } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import CookPlan from '@/components/CookPlan'
import { useMenuCook } from '@/hooks/useMenus'
import { useAuth } from '@/context/AuthContext'

// Cook a whole menu (docs/adr/0033): the plan for the household's menu, with each recipe's saved swap applied.
export default function MenuCook() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { unitPrefs } = useAuth()
  const { menu, recipes, loading, error } = useMenuCook(id)
  const back = <Link to={`/menus/${id}`} className="text-sm font-semibold text-primary-text underline underline-offset-2">← Back to the menu</Link>

  if (loading) return <p className="flex items-center gap-2 px-6 py-12 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>
  if (error) return <div className="px-6 py-12 text-sm"><p className="text-destructive" role="alert">{error}</p><Link to="/menus" className="font-semibold text-primary-text underline">Back to menus</Link></div>
  if (recipes.length === 0) return <div className="px-6 py-12 text-sm"><p>There is nothing to cook yet. Add recipes to the menu first.</p>{back}</div>
  return <CookPlan key={id} menuName={menu.name} guests={menu.guests} recipes={recipes} prefs={unitPrefs} storageKey={`apicius-cook-${id}`} top={back}
    onOpenRecipe={(recipeId) => navigate('/recipes', { state: { openRecipeId: recipeId } })} />
}
