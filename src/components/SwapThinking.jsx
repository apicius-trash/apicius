import { Drumstick, Leaf } from 'lucide-react'
import { swapThinkingIcon } from '@/lib/proteinSwap'

// Shown while Gemini looks for protein swaps (7 Dec 2026): a leaf (all vegetarian), a
// drumstick (all with meat), or half of each (half & half), bobbing gently. Still when the
// device asks for reduced motion.
export default function SwapThinking({ direction, mode, children }) {
  const icon = swapThinkingIcon(direction, mode)
  const size = 'h-10 w-10'
  return (
    <div className="flex items-center gap-4 py-2" aria-live="polite">
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-secondary/15 text-secondary motion-safe:animate-bounce" aria-hidden="true">
        {icon === 'leaf' && <Leaf className={size} />}
        {icon === 'drumstick' && <Drumstick className={`${size} text-primary-text`} />}
        {icon === 'split' && (
          <span className={`relative ${size}`}>
            <Leaf className={`absolute inset-0 ${size} [clip-path:inset(0_50%_0_0)]`} />
            <Drumstick className={`absolute inset-0 ${size} text-primary-text [clip-path:inset(0_0_0_50%)]`} />
          </span>
        )}
      </span>
      <p className="text-sm text-muted-foreground">{children}</p>
    </div>
  )
}
