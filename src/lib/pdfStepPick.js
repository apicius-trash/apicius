// Keeps only the step photos among the images on a recipe PDF's steps page (8 Dec 2026).
// Some layouts put a big photo of the finished dish on that page too. If it is counted as a
// step photo, there is one photo too many and none of the step photos are shown.

// An image this many times bigger than the typical (median) one is a hero photo, not a step.
const HERO_AREA_RATIO = 3

const area = (r) => (r.x1 - r.x0) * (r.y1 - r.y0)

export function dropHeroImages(rects) {
  const list = rects ?? []
  // With one or two images there is nothing to compare them with.
  if (list.length < 3) return list
  const areas = list.map(area).sort((a, b) => a - b)
  const median = areas[Math.floor(areas.length / 2)]
  return list.filter(r => area(r) <= median * HERO_AREA_RATIO)
}
