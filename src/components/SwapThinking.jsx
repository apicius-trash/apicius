import { Drumstick, Leaf, Sprout } from 'lucide-react'
import { swapThinkingIcon } from '@/lib/proteinSwap'

// Shown while Gemini looks for protein swaps (7 Dec 2026): the recipe's own diet on the left, the new one on
// the right (two when the dish is split), with dots travelling from one to the other. A drumstick is meat,
// a leaf vegetarian, a sprout vegan (ADR 0027). The dots stay still when the device asks for reduced motion.
const STYLE = {
  leaf: { Icon: Leaf, tone: 'bg-secondary/15 text-secondary' },
  sprout: { Icon: Sprout, tone: 'bg-secondary/15 text-secondary' },
  drumstick: { Icon: Drumstick, tone: 'bg-primary/15 text-primary-text' },
}

function Bubble({ icon }) {
  const box = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full'
  const names = icon === 'both' ? ['leaf', 'drumstick'] : Array.isArray(icon) ? icon : null
  if (names) {
    return (
      <span className="flex shrink-0 items-center gap-1">
        {names.map((name) => {
          const { Icon, tone } = STYLE[name]
          return <span key={name} className={`${box} h-9 w-9 ${tone}`}><Icon className="h-5 w-5" /></span>
        })}
      </span>
    )
  }
  const { Icon, tone } = STYLE[icon]
  return <span className={`${box} ${tone}`}><Icon className="h-6 w-6" /></span>
}

export default function SwapThinking({ direction, mode, diet = null, children }) {
  const icons = swapThinkingIcon(direction, mode, diet)
  const last = Array.isArray(icons?.to) ? icons.to[icons.to.length - 1] : icons?.to
  const dot = last === 'drumstick' ? 'bg-primary-text' : 'bg-secondary'
  return (
    <div className="flex flex-wrap items-center gap-4 py-2" aria-live="polite">
      {icons && (
        <span className="flex items-center gap-1" aria-hidden="true">
          <Bubble icon={icons.from} />
          <span className="relative h-2 w-14 overflow-hidden">
            {[0, 0.5, 1].map((delay) => (
              <span
                key={delay}
                className={`swap-dot absolute top-0 h-2 w-2 rounded-full ${dot}`}
                style={{ animationDelay: `${delay}s` }}
              />
            ))}
          </span>
          <Bubble icon={icons.to} />
        </span>
      )}
      <p className="text-sm text-muted-foreground">{children}</p>
    </div>
  )
}
