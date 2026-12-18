import { AiBadge } from '@/components/DishSection'
import { dishDetail, photoDishes, tasteAtlasLink } from '@/lib/foodDishes'

// Every dish of a food photo, one line per plate (docs/adr/0034): name, cuisine and country, an
// "AI estimate" badge for dishes tagged automatically, and optionally a TasteAtlas link.
export default function DishLines({ photo, tasteAtlas = false }) {
  const dishes = photoDishes(photo)
  if (dishes.length === 0) return null
  return (
    <ul className="space-y-2">
      {dishes.map(d => (
        <li key={d.position}>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold">
            <span>{d.name}{dishDetail(d) && <span className="font-normal text-muted-foreground"> · {dishDetail(d)}</span>}</span>
            {d.from === 'ai' && <AiBadge />}
          </p>
          {tasteAtlas && (
            <a href={tasteAtlasLink(d.name)} target="_blank" rel="noreferrer" className="text-[12px] underline">Look up on TasteAtlas</a>
          )}
        </li>
      ))}
    </ul>
  )
}
