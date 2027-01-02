import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet'
import TechniqueDrawing from '@/components/TechniqueDrawing'
import { techniqueById } from '@/lib/techniques'

// What a technique word in a step means (docs/adr/0040): a panel from the bottom, over the recipe, so nobody loses their
// place. onChange(id) shows another technique, onChange(null) closes it. The full page opens in a new tab.
export default function TechniquePanel({ id, onChange }) {
  const technique = techniqueById(id)
  return (
    <Sheet open={Boolean(technique)} onOpenChange={open => { if (!open) onChange(null) }}>
      {technique && (
        // Escape closes only this panel, not the recipe behind it.
        <SheetContent side="bottom" className="mx-auto max-h-[88vh] max-w-xl overflow-y-auto rounded-t-3xl px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-12"
          onEscapeKeyDown={e => e.stopPropagation()}>
          <TechniqueDrawing id={technique.id} className="mx-auto w-full max-w-[340px] shrink-0" />
          <div className="flex flex-col gap-1.5">
            <SheetTitle className="text-2xl font-bold leading-tight">{technique.name}</SheetTitle>
            <SheetDescription className="text-[15px] leading-relaxed text-foreground">{technique.meaning}</SheetDescription>
          </div>
          <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-[15px] leading-relaxed marker:font-semibold">
            {technique.how.map(step => <li key={step}>{step}</li>)}
          </ol>
          {technique.notTheSame?.length > 0 && (
            <div className="flex flex-col gap-1 rounded-xl bg-muted px-4 py-3 text-sm leading-relaxed">
              <p className="font-semibold">Not the same as</p>
              {technique.notTheSame.map(other => (
                <p key={other.id}>
                  <button type="button" onClick={() => onChange(other.id)} className="font-semibold text-primary-text underline underline-offset-2">
                    {techniqueById(other.id).name}
                  </button>: {other.text}
                </p>
              ))}
            </div>
          )}
          <a href={`/techniques#${technique.id}`} target="_blank" rel="noopener" className="self-start text-sm font-semibold text-primary-text underline underline-offset-2">
            All techniques and sources
          </a>
        </SheetContent>
      )}
    </Sheet>
  )
}
