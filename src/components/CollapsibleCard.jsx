import { useId, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { cardIsOpen } from '@/lib/socialCards'
import { cn } from '@/lib/utils'

// A Social tab card that starts collapsed (docs/adr/0008). Tap the title to open or close it. `waiting` is how many things
// are waiting for the person: above zero, the card starts open. `forced` keeps it open while something is in progress.
// `actions` (buttons beside the title) show only while the card is open. What the person opened is not remembered.
export default function CollapsibleCard({
  title, titleClassName = 'text-[28px]', waiting = 0, forced = false, actions = null, className, contentClassName, id, children,
}) {
  const [choice, setChoice] = useState(null)
  const open = cardIsOpen({ choice, waiting, forced })
  const bodyId = useId()
  return (
    <Card id={id} className={className}>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <button type="button" aria-expanded={open} aria-controls={open ? bodyId : undefined} onClick={() => setChoice(!open)}
          className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <CardTitle className={titleClassName}>{title}</CardTitle>
          <ChevronDown className={cn('h-5 w-5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden="true" />
        </button>
        {open && actions}
      </CardHeader>
      {open && <CardContent id={bodyId} className={contentClassName}>{children}</CardContent>}
    </Card>
  )
}
