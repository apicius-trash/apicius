// A recipe's original name (its title in the source's own language), shown in round brackets under the English name.
// Pure; tested in src/tests/originalName.test.js. What is stored is cleaned by cleanOriginalName (recipeOutput.ts).

/** "(Seco de pollo)", or null when the recipe has no original name. */
export function originalNameLabel(recipe) {
  const text = recipe?.original_name?.trim()
  return text ? `(${text})` : null
}
