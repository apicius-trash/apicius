// Colour for the protein label on recipe cards and in the list view. One colour per protein; anything
// unknown or missing gets the Other colour. Every background keeps white text at a contrast of 4.5 or better.
export const PROTEINS = ['Chicken', 'Beef', 'Pork', 'Turkey', 'Seafood', 'Vegetarian', 'Other']

const COLORS = {
  chicken: '#B45309', // amber
  beef: '#B91C1C', // red
  pork: '#BE185D', // rose
  turkey: '#7A4B2A', // brown
  seafood: '#1D4ED8', // blue
  vegetarian: '#15803D', // green
  other: '#52525B', // grey
}

export function proteinColor(protein) {
  const key = String(protein ?? '').trim().toLowerCase()
  return { bg: COLORS[key] ?? COLORS.other, fg: '#FFFFFF' }
}
