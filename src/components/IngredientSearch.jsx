import { useEffect, useRef, useState } from 'react'
import { Search, Loader2, X, Camera } from 'lucide-react'
import { searchNotice } from '@/lib/searchNotice'

export default function IngredientSearchBar({
  query,
  onQueryChange,
  suggestions,
  loading,
  selected,
  onSelect,
  onRemove,
  mode = 'all',
  onModeChange,
  onPantryPhotos,
  pantryBusy = false,
  recipeCount = null,
}) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef(null)
  const inputRef = useRef(null)
  const photoRef = useRef(null)

  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  function handlePick(term) {
    onSelect(term)
    onQueryChange('')
    setOpen(false)
  }

  const availableSuggestions = suggestions.filter(s => !selected.includes(s))

  return (
    <div ref={containerRef} className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <label htmlFor="ingredient-search" className="text-sm text-muted-foreground">
          Search by recipe name or course, or add ingredients a recipe must use
        </label>
        {onPantryPhotos && (
          <>
            <input
              ref={photoRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={e => { const files = [...e.target.files]; e.target.value = ''; onPantryPhotos(files) }}
            />
            <button
              type="button"
              disabled={pantryBusy}
              onClick={() => photoRef.current?.click()}
              className="inline-flex h-9 items-center gap-2 rounded-full border border-input px-3.5 text-sm font-semibold hover:bg-accent disabled:opacity-60"
              title="Take or choose up to 5 photos of your pantry, fridge or shelves. They are not kept."
            >
              {pantryBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Camera className="h-4 w-4" aria-hidden="true" />}
              {pantryBusy ? 'Reading photos…' : 'Add from a photo'}
            </button>
          </>
        )}
      </div>
      <div className="relative">
        <div
          className="flex min-h-14 flex-wrap items-center gap-2.5 rounded-2xl border border-input bg-card py-2 pl-4 pr-3 focus-within:ring-2 focus-within:ring-ring cursor-text"
          onClick={() => inputRef.current?.focus()}
        >
          {loading
            ? <Loader2 className="h-5 w-5 shrink-0 text-muted-foreground animate-spin" aria-hidden="true" />
            : <Search className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          }
          {selected.map(term => (
            <span
              key={term}
              className="inline-flex h-[34px] items-center gap-1.5 rounded-full bg-secondary/15 pl-3 pr-1.5 text-sm font-semibold text-secondary"
            >
              {term}
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); onRemove(term) }}
                className="flex h-[26px] w-[26px] items-center justify-center rounded-full hover:bg-secondary/20"
                aria-label={`Remove ${term}`}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </span>
          ))}
          <input
            ref={inputRef}
            id="ingredient-search"
            type="search"
            autoComplete="off"
            placeholder={selected.length ? 'Add another ingredient…' : 'Try poblano, dessert, or an ingredient like chicken'}
            value={query}
            onChange={e => { onQueryChange(e.target.value); setOpen(true) }}
            onFocus={() => setOpen(true)}
            onKeyDown={e => {
              if (e.key === 'Backspace' && query === '' && selected.length > 0) onRemove(selected[selected.length - 1])
            }}
            className="h-10 min-w-0 flex-[1_1_220px] bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground"
          />
        </div>
        {selected.length > 0 && onModeChange && (
          <div role="radiogroup" aria-label="What the ingredients mean" className="mt-2.5 flex flex-wrap items-center gap-2 text-sm">
            {[
              ['all', 'Must contain', 'Only recipes that use every ingredient'],
              ['have', 'What I have', 'Recipes that use any of them, fewest missing ingredients first'],
            ].map(([key, label, hint]) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={mode === key}
                title={hint}
                onClick={() => onModeChange(key)}
                className={`h-9 rounded-full border px-3.5 font-semibold transition-colors ${
                  mode === key ? 'border-foreground bg-foreground text-background' : 'border-input text-muted-foreground hover:text-foreground'
                }`}
              >
                {label}
              </button>
            ))}
            <span className="text-muted-foreground">{mode === 'have' ? 'Fewest missing first' : 'Uses every ingredient'}</span>
          </div>
        )}
        {open && availableSuggestions.length > 0 && (
          <ul className="absolute z-10 mt-1 w-full rounded-xl border border-border bg-popover text-popover-foreground shadow-md max-h-60 overflow-y-auto py-1">
            {availableSuggestions.map(term => (
              <li key={term}>
                <button
                  type="button"
                  className="w-full text-left px-4 py-2.5 text-sm hover:bg-accent hover:text-accent-foreground"
                  onClick={() => handlePick(term)}
                >
                  {term}
                </button>
              </li>
            ))}
          </ul>
        )}
        {open && query.trim().length >= 2 && !loading && availableSuggestions.length === 0 && (
          (() => {
            const notice = searchNotice({ query, count: recipeCount })
            if (!notice) {
              return (
                <div className="absolute z-10 mt-1 w-full rounded-xl border border-border bg-popover text-popover-foreground shadow-md px-4 py-2.5 text-sm text-muted-foreground">
                  No matching ingredients. Recipes are still filtered by name and course.
                </div>
              )
            }
            // Tapping the message closes the keyboard and scrolls to the recipes.
            return (
              <button
                type="button"
                disabled={recipeCount === 0}
                onClick={() => {
                  inputRef.current?.blur()
                  setOpen(false)
                  setTimeout(() => document.getElementById('recipe-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
                }}
                className={`absolute z-10 mt-1 w-full rounded-xl border px-4 py-3 text-left text-sm font-semibold shadow-md ${
                  recipeCount > 0 ? 'border-primary bg-popover text-foreground' : 'border-border bg-popover text-muted-foreground'
                }`}
              >
                {notice}{recipeCount > 0 ? ' ↓' : ''}
              </button>
            )
          })()
        )}
      </div>
    </div>
  )
}
