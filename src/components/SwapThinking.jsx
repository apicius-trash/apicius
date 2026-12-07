import { Drumstick, Leaf } from 'lucide-react'
import { swapThinkingIcon } from '@/lib/proteinSwap'

// Shown while Gemini looks for protein swaps (7 Dec 2026): the recipe's protein on the left,
// the new one on the right (both, for half & half), with dots travelling from one to the
// other. The dots stay still when the device asks for reduced motion.
const VEG = 'bg-secondary/15 text-secondary'
const MEAT = 'bg-primary/15 text-primary-text'

function Bubble({ icon }) {
  const box = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full'
  if (icon === 'leaf') return <span className={`${box} ${VEG}`}><Leaf className="h-6 w-6" /></span>
  if (icon === 'drumstick') return <span className={`${box} ${MEAT}`}><Drumstick className="h-6 w-6" /></span>
  return (
    <span className="flex shrink-0 items-center gap-1">
      <span className={`${box} h-9 w-9 ${VEG}`}><Leaf className="h-5 w-5" /></span>
      <span className={`${box} h-9 w-9 ${MEAT}`}><Drumstick className="h-5 w-5" /></span>
    </span>
  )
}

export default function SwapThinking({ direction, mode, children }) {
  const icons = swapThinkingIcon(direction, mode)
  const dot = icons?.to === 'drumstick' ? 'bg-primary-text' : 'bg-secondary'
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
