import { ChevronDown } from 'lucide-react'
import { dishHistoryOf } from '@/lib/dishHistory'

const link = 'underline underline-offset-2 hover:text-foreground'

// Where the dish comes from (docs/adr/0039): one folded line under the recipe's title, in the app and on share links.
// Nothing for a recipe without a history.
export default function DishHistory({ recipe }) {
  const history = dishHistoryOf(recipe)
  if (!history) return null
  return (
    <details className="group max-w-[640px]">
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-[15px] font-semibold [&::-webkit-details-marker]:hidden">
        {history.heading}
        <ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="flex flex-col gap-2 pb-1">
        <p className="text-[15px] leading-relaxed">{history.text}</p>
        <p className="text-[13px] text-muted-foreground">
          Written by AI from Wikipedia:{' '}
          <a href={history.url} target="_blank" rel="noopener noreferrer" className={link}>{history.title}</a>
          {' · '}
          <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener noreferrer" className={link}>CC BY-SA 4.0</a>
        </p>
      </div>
    </details>
  )
}
