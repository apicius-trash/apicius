# 0040. Cooking techniques, explained from the recipe steps

- Status: Proposed (Chris decided 1 Jan 2027; David to review)
- Date: 2027-01-01
- Deciders: Chris
- Related: ADR 0025 (ingredient names in the steps), ADR 0020 (share links), ADR 0031 (menus)

## Context

Recipes say "dice", "simmer" or "deglaze" as if everyone knows what that means. Beginning cooks often don't. Chris wants those words explained where they are used, with pictures, and a section that explains them all. The explanations have to come from an established culinary source.

## Decision

1. **Twelve techniques to start with,** in four groups: chop, dice, mince, slice; boil, simmer, poach, steam; sauté, sear; deglaze, fold. More can be added to the list later.
2. **The texts are in the code** (`src/lib/techniques.js`), written in our own words from university and culinary school sources, which are named and linked on each technique: Iowa State University, the extensions of Utah, Minnesota and Michigan State, and Culinary Foundations (Chef John Folse Culinary Institute). Some of these have a non-commercial license (CC BY-NC-SA), so their text and pictures are not copied; facts such as a temperature or a size are used with the source named.
3. **Where sources disagree** the culinary school standard is used (dice: ¼, ½ and ¾ inch). "Searing seals in the juices", which some of them say, is left out: it is not true.
4. **Words are found in the browser** (`src/lib/techniqueWords.js`) from a fixed list with tests. No AI, no database change, and it works on every recipe at once. It is cautious: "minced beef", "pork chops", canned "chopped tomatoes", "a slice of lemon" and "let the steam escape" are not techniques, and "fold" counts only when it means mixing. Each technique is linked once per step.
5. **Tapping a word opens a small panel** with the picture, the meaning and how to do it, and a link to the full page. The reader keeps their place in the recipe. A switch above the steps turns the links off, remembered on the device.
6. **A Techniques page,** reached with a button next to Menus on the Recipes page, groups all of them and puts look-alikes side by side.
7. **Simple drawings in the app's own style,** some animated where movement explains something, drawn as SVG in the code to the sizes and temperatures in the sources.
8. **Three pull requests:** (a) this ADR, the texts, the word finder and its tests; (b) the Techniques page with the drawings; (c) the links and the panel in the steps, also on share and menu links. Not on the Cook this menu page: tapping a step there ticks it off, so a link in it would be hit by mistake.

## Consequences

- No database change, migration, function, processor or cost.
- Recipe steps are in English (parse-recipe translates), so one list of words is enough.
- Some words will be missed, and now and then a link will be wrong; the list and its tests grow with real examples.
- The texts are ours to keep right. Each names its sources, so anyone can check them.

## Alternatives considered

- **Gemini writes the explanations or finds the words:** rejected; it costs money on every recipe and can be wrong, for a dozen words that never change.
- **Copying a textbook's text and pictures:** rejected; the licenses differ, two are non-commercial, and the pictures have no shared style.
- **Links to videos only:** rejected as the main form; you can't watch a video with wet hands in the middle of a step. A link to one can be added later.
