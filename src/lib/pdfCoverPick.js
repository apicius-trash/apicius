// Picks the dish photo printed in a recipe PDF to use as its cover (7 Dec 2026).
// Given the on-page image rectangles found on each page (see findImageRectsOnPage in
// pdfStepImages.js), returns the photo-shaped ones, largest first, so the caller can crop
// the first one and fall through to the next if that crop comes out blank.

// Width / height. Dish photos are roughly landscape to portrait; thinner shapes are
// banners, borders or strips.
const MIN_ASPECT = 0.4
const MAX_ASPECT = 2.5

export function rankCoverCandidates(rectsByPage) {
  const candidates = []
  rectsByPage.forEach((rects, i) => {
    for (const rect of rects ?? []) {
      const width = rect.x1 - rect.x0
      const height = rect.y1 - rect.y0
      if (width <= 0 || height <= 0) continue
      const aspect = width / height
      if (aspect < MIN_ASPECT || aspect > MAX_ASPECT) continue
      candidates.push({ page: i + 1, rect, area: width * height })
    }
  })
  // Largest first; Array.prototype.sort is stable, so equal sizes keep page order.
  candidates.sort((a, b) => b.area - a.area)
  return candidates.map(({ page, rect }) => ({ page, rect }))
}
