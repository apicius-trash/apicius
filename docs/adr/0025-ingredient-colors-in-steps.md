# 0025. Ingredients in the steps are color-coded by type

- Status: Proposed (Chris decided 15 Dec 2026; David to review)
- Date: 2026-12-15
- Deciders: Chris
- Related: the shopping aisles (`src/lib/aisles.js`), step text scaling (`src/lib/scaling.js`), ADR 0019 (ingredients in order of use), ADR 0020 (share links)

## Context

While cooking, people read a step ("Stir the poblano and the beans into the pork") and then look back up the ingredient list to find the amount. Steps are plain text, so nothing in them stands out. The ingredient list already knows each ingredient's name, and the Shopping tab already sorts ingredient names into aisles (`aisleFor`).

## Decision

1. **Ingredient names in a step are colored by type and underlined.** The type is the shopping aisle of the ingredient (`aisleFor`): Produce, Meat & fish, Dairy & eggs, Bakery, Pantry, Herbs & spices. One list of types, so an ingredient has the same type on every screen. Household and Other get no color (nothing in a step is highlighted for them).
2. **Not color alone.** Each highlighted name also has a dotted underline, so it still reads for people who cannot tell the colors apart. The colors are chosen for enough contrast on both the light and the dark theme, and live in one place in the theme.
3. **Tapping a highlighted name opens a small popup** with the ingredient as the list shows it: scaled to the servings chosen and in the viewer's units (cups as fractions, per the US fractions rule), for example "½ cup White Cheddar Cheese". It closes on tapping elsewhere. It does not scroll the page, so a phone user keeps their place in the steps.
4. **On by default, with a switch above the steps.** The choice is remembered on that device (`localStorage`), not in the database. It applies to the recipe page and to the shared-recipe page.
5. **Finding the names is done in the browser, from the recipe's own ingredient list**, by a pure function in `src/lib` with tests written first. Nothing is stored and no Gemini call is added. The rule is deliberately cautious: a missed name is better than a wrong highlight.
   - A name is cleaned first: anything in brackets ("(Contains: Milk)") and anything after a comma is dropped, as for the shopping list.
   - **Whole name or canonical name:** the full cleaned `name` or the `canonical_name` appears in the step as whole words, any letter case, accents ignored, with a plural (`s`, `es`) allowed. "Black Beans" is found in "drain the black beans".
   - **Distinctive words:** a single word of the name also counts when it is the only ingredient in this recipe that has that word and it is not a generic word. "poblanos" finds "Poblano Pepper"; "onion" finds "Yellow Onion"; "cheddar" finds "White Cheddar Cheese". Generic words never count alone: colors and sizes (red, green, yellow, white, black, large, small, fresh), forms (ground, dried, whole, sliced), and container words (pepper, paste, sauce, oil, stock, powder, blend, seasoning, cheese, cream, spice, mix). So "tomato" alone does not light up when the recipe has both "Roma Tomato" and "Tomato Paste", but "tomato paste" in a step finds the paste.
   - **Longest match wins.** Overlapping candidates keep the longest. If the same words could be two different ingredients, nothing is highlighted.
   - Words inside an amount ("1 cup") and the temperature markers are not touched; matching runs on the finished step text.
6. **Built in steps**, each its own PR: (a) this ADR; (b) the pure matcher in `src/lib` and its tests; (c) showing it in the steps with the popup and the switch, on both pages; (d) README and docs.

## Consequences

- People see what to grab and can check the amount without leaving the step.
- No database change, no migration, no new function, and old recipes work at once.
- Names the rule cannot be sure about stay plain. Some will be missed (an ingredient called by a nickname in the step); this is accepted and the rule can grow with real examples.
- The type of an ingredient depends on the aisle keyword rules, so a wrong aisle on the Shopping tab is also a wrong color here, and fixing one fixes both.
- A new piece of UI state on the device (the switch) and a small popup component.

## Alternatives considered

- **Gemini marks the ingredients when it reads the recipe:** more accurate for nicknames, but it needs a Reparse of every old recipe, costs tokens, and adds one more thing for the output check to handle. Can be added later if the cautious rule misses too much.
- **Highlight every word that looks like food:** rejected; wrong highlights ("pepper" in every pepper) teach people to ignore the colors.
- **Tap to scroll to the ingredient list:** rejected (Chris, 15 Dec); on a phone it loses your place in the steps.
- **A new list of types just for colors:** rejected; a second list to keep in step with the aisles.
- **Color only, no underline:** rejected; not readable for everyone.
