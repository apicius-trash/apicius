import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import { useProfile } from '@/hooks/useProfile'
import { memberSinceText, photoPlaces, profileEmptyText, profileSummary } from '@/lib/profile'

const dateLabel = (iso) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

function Picture({ person }) {
  const [broken, setBroken] = useState(false)
  const initial = (person.display_name ?? '?')[0].toUpperCase()
  return person.avatar_url && !broken
    ? <img src={person.avatar_url} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} className="h-20 w-20 shrink-0 rounded-full object-cover" />
    : <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full bg-muted text-2xl font-bold" aria-hidden="true">{initial}</span>
}

// A person's page (docs/adr/0021): who they are and what you can see of what they added. Every list and
// count is of rows your own login may already read, so someone else may see different numbers.
export default function Profile() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { session } = useAuth()
  const { state, person, recipes, photos, comments, coverUrls } = useProfile(id)
  const isMe = session?.user?.id === id
  const openRecipe = (recipeId) => navigate('/recipes', { state: { openRecipeId: recipeId } })

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <Button variant="ghost" onClick={() => navigate(-1)}><ArrowLeft className="h-4 w-4" /> Back</Button>
      </div>

      {state === 'loading' && (
        <div className="flex justify-center py-16" role="status" aria-label="Loading profile"><Loader2 className="h-6 w-6 animate-spin" /></div>
      )}
      {state === 'unavailable' && (
        <Card><CardContent className="py-8">
          <h1 className="text-xl font-bold">This person isn&apos;t available</h1>
          <p className="mt-2 text-sm text-muted-foreground">They may have left the app, or their account is not active right now. <Link to="/social" className="underline">Back to Social</Link></p>
        </CardContent></Card>
      )}
      {state === 'error' && (
        <Card><CardContent className="py-8">
          <h1 className="text-xl font-bold">Couldn&apos;t load this page</h1>
          <p className="mt-2 text-sm text-muted-foreground">Wait a moment and reload.</p>
        </CardContent></Card>
      )}

      {state === 'ok' && (
        <>
          <header className="flex items-center gap-4">
            <Picture person={person} />
            <div>
              <h1 className="text-[28px] font-bold leading-tight">{person.display_name}{isMe && <span className="text-base font-normal text-muted-foreground"> (you)</span>}</h1>
              <p className="text-sm text-muted-foreground">{memberSinceText(person.created_at)}</p>
            </div>
          </header>

          <SummaryRow summary={profileSummary({ recipes, photos })} />
          {!isMe && <p className="-mt-3 text-[13px] text-muted-foreground">Counts are of what you can see.</p>}

          <Card>
            <CardHeader><CardTitle className="text-[22px]">Recipes · {recipes.length}</CardTitle></CardHeader>
            <CardContent>
              {recipes.length === 0 ? <p className="text-sm text-muted-foreground">{profileEmptyText('recipes', { isMe })}</p> : (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {recipes.map(r => (
                    <li key={r.id}>
                      <button type="button" onClick={() => openRecipe(r.id)} className="flex w-full flex-col gap-1.5 text-left hover:opacity-80">
                        {coverUrls[r.cover_path]
                          ? <img src={coverUrls[r.cover_path]} alt="" loading="lazy" className="aspect-[4/3] w-full rounded-[14px] object-cover" />
                          : <span className="flex aspect-[4/3] w-full items-center justify-center rounded-[14px] bg-muted text-sm text-muted-foreground">No photo</span>}
                        <span className="text-sm font-semibold">{r.name ?? r.filename}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-[22px]">Food photos · {photos.length}</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {photos.length === 0 ? <p className="text-sm text-muted-foreground">{profileEmptyText('photos', { isMe })}</p> : (
                <>
                  <ul className="flex flex-wrap gap-2" aria-label="Places">
                    {photoPlaces(photos).slice(0, 8).map(p => (
                      <li key={p.name} className="rounded-full border border-border bg-card px-3 py-1 text-[13px]">{p.name} · {p.count}</li>
                    ))}
                  </ul>
                  <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {photos.map(p => (
                      <li key={p.id} className="flex flex-col gap-1">
                        {p.thumbUrl
                          ? <img src={p.thumbUrl} alt={p.dish_name || p.place_name || 'Food photo'} loading="lazy" className="aspect-square w-full rounded-[12px] object-cover" />
                          : <span className="aspect-square w-full rounded-[12px] bg-muted" />}
                        <span className="truncate text-[12px] text-muted-foreground">{p.dish_name || p.place_name || ''}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-[22px]">Recent comments</CardTitle></CardHeader>
            <CardContent>
              {comments.length === 0 ? <p className="text-sm text-muted-foreground">{profileEmptyText('comments', { isMe })}</p> : (
                <ul className="flex flex-col gap-3">
                  {comments.map(c => (
                    <li key={c.id} className="rounded-[14px] border border-border bg-card px-4 py-3 text-sm">
                      <p className="text-muted-foreground">
                        On <button type="button" onClick={() => openRecipe(c.recipe.id)} className="font-semibold text-primary-text underline underline-offset-2 hover:opacity-80">{c.recipe.name ?? c.recipe.filename}</button> · {dateLabel(c.created_at)}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap">{c.body}</p>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  )
}

function SummaryRow({ summary }) {
  const items = [['Recipes', summary.recipes], ['Photos', summary.photos], ['Places', summary.places]]
  return (
    <dl className="grid grid-cols-3 gap-3">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-[14px] border border-border bg-card p-4 text-center">
          <dd className="text-2xl font-bold">{value}</dd>
          <dt className="text-[13px] text-muted-foreground">{label}</dt>
        </div>
      ))}
    </dl>
  )
}
