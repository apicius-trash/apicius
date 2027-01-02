// Cooking techniques for beginners (docs/adr/0040): what the words in a recipe step mean. Written in our own words from
// the sources named on each one. The words are found in steps by techniqueWords.js. Pure data; tested in
// src/tests/techniques.test.js.

export const GROUPS = [
  { id: 'cutting', name: 'Cutting' },
  { id: 'water', name: 'Cooking with water' },
  { id: 'fat', name: 'Cooking with fat' },
  { id: 'mixing', name: 'Sauces and mixing' },
]

const IOWA = {
  name: 'Iowa State University, Basic Scientific Food Preparation Lab Manual',
  url: 'https://iastate.pressbooks.pub/foodpreparationlab/chapter/appendix-d-glossary-of-cooking-terms/',
}
const MINNESOTA = {
  name: 'University of Minnesota Extension, Cooking terms glossary',
  url: 'https://reallifegoodfood.umn.edu/kitchen-skills-and-tips/cooking-terms-glossary',
}
const UTAH = {
  name: 'Utah State University Extension, Knife Skills',
  url: 'https://extension.usu.edu/fscreate/files/handout_knife_skills.pdf',
}
const MICHIGAN = {
  name: 'Michigan State University Extension, Master Basic Knife Skills',
  url: 'https://www.canr.msu.edu/resources/mater-basic-knife-skills',
}
const NICHOLLS_URL = 'https://workforce.libretexts.org/Bookshelves/Food_Production_Service_and_Culinary_Arts/Culinary_Foundations_(Cheramie_and_Thibodeaux)'
const NICHOLLS = {
  name: 'Chef John Folse Culinary Institute, Culinary Foundations',
  url: `${NICHOLLS_URL}/11:_Appendices/11.03:_Basic_Cooking_Methods`,
}
const NICHOLLS_STEAM = {
  name: 'Chef John Folse Culinary Institute, Culinary Foundations',
  url: `${NICHOLLS_URL}/05:_Emulsions_and_Steaming/5.02:_The_Cooking_techniques_-_Steaming`,
}

const CLAW = 'Hold the food with your fingertips curled under, like a claw. Your knuckles guide the knife.'

export const TECHNIQUES = [
  {
    id: 'chop', name: 'Chop', group: 'cutting',
    meaning: 'Cut into bite-size pieces. They don’t have to be neat or all the same shape.',
    how: [
      CLAW,
      'Keep the tip of the knife on the board and push down and away in a rocking motion.',
      '“Roughly chop” means bigger pieces, “finely chop” means smaller ones.',
    ],
    notTheSame: [
      { id: 'dice', text: 'Diced pieces are even cubes.' },
      { id: 'mince', text: 'Minced pieces are much finer.' },
    ],
    sources: [IOWA, UTAH, MICHIGAN],
  },
  {
    id: 'dice', name: 'Dice', group: 'cutting',
    meaning: 'Cut into small cubes of the same size, so they all cook in the same time.',
    how: [
      'Cut the food into slices, the slices into sticks, and the sticks into cubes.',
      'Small dice is ¼ inch (6 mm), medium ½ inch (13 mm) and large ¾ inch (19 mm).',
      'If the recipe gives no size, go for small to medium.',
    ],
    notTheSame: [
      { id: 'chop', text: 'Chopped pieces can be rough and uneven.' },
      { id: 'mince', text: 'Minced pieces are finer than the smallest dice.' },
    ],
    sources: [UTAH, IOWA],
  },
  {
    id: 'mince', name: 'Mince', group: 'cutting',
    meaning: 'Cut into the tiniest pieces you can. Mostly for garlic, ginger and herbs.',
    how: [
      'Chop the food first.',
      'Keep the tip of the knife on the board and rock the blade back and forth over the pile.',
      'Scrape the pile together and go again until the pieces are tiny.',
    ],
    notTheSame: [
      { id: 'chop', text: 'Chopped pieces are bite-size.' },
      { id: 'dice', text: 'Diced pieces are even cubes you can still see.' },
    ],
    sources: [IOWA, UTAH],
  },
  {
    id: 'slice', name: 'Slice', group: 'cutting',
    meaning: 'Cut into flat, usually thin pieces.',
    how: [
      'Give round food a flat side first, so it can’t roll.',
      CLAW,
      'Push the knife down and away, and keep every slice equally thick.',
    ],
    sources: [IOWA, UTAH, MICHIGAN],
  },
  {
    id: 'boil', name: 'Boil', group: 'water',
    meaning: 'Cook in water that is as hot as it gets: 212 °F (100 °C), with big bubbles breaking all the time.',
    how: [
      'Put a lid on the pot and use high heat to get there faster.',
      'It boils when big bubbles keep coming and stirring doesn’t stop them.',
      '“Bring to a boil, then simmer” means: turn the heat down once it boils.',
    ],
    notTheSame: [
      { id: 'simmer', text: 'Simmering is cooler, with small bubbles.' },
    ],
    sources: [NICHOLLS, MINNESOTA],
  },
  {
    id: 'simmer', name: 'Simmer', group: 'water',
    meaning: 'Cook in liquid just below boiling, 180–205 °F (82–96 °C), with small, slow bubbles.',
    how: [
      'Bring the liquid to a boil, then turn the heat down low.',
      'Look for tiny bubbles that just break the surface.',
      'Big bubbles? Turn it down. A lid keeps the liquid in, no lid makes a sauce thicker.',
    ],
    notTheSame: [
      { id: 'boil', text: 'Boiling has big bubbles that never stop.' },
      { id: 'poach', text: 'Poaching is cooler still, with almost no bubbles.' },
    ],
    sources: [NICHOLLS, IOWA],
  },
  {
    id: 'poach', name: 'Poach', group: 'water',
    meaning: 'Cook gently in hot liquid that barely moves, 160–180 °F (71–82 °C). For eggs, fish and chicken.',
    how: [
      'Heat enough water or stock to cover the food.',
      'Keep it below a simmer: a few small bubbles on the bottom, a calm surface.',
      'Slide the food in gently, and lift it out with a slotted spoon.',
    ],
    notTheSame: [
      { id: 'simmer', text: 'Simmering is hotter, with bubbles at the surface.' },
      { id: 'steam', text: 'Steamed food never touches the water.' },
    ],
    sources: [NICHOLLS],
  },
  {
    id: 'steam', name: 'Steam', group: 'water',
    meaning: 'Cook above boiling water, in the hot steam. The food doesn’t touch the water.',
    how: [
      'Bring a small layer of water to a simmer in a pot.',
      'Put the food in a basket above it. The water must stay below the basket.',
      'Keep the lid on. Steam burns, so open the lid away from your face.',
    ],
    notTheSame: [
      { id: 'poach', text: 'Poached food lies in the liquid.' },
      { id: 'boil', text: 'Boiled food is in the water and gets knocked about.' },
    ],
    sources: [NICHOLLS_STEAM, NICHOLLS, MINNESOTA],
  },
  {
    id: 'saute', name: 'Sauté', group: 'fat',
    meaning: 'Cook small pieces quickly in a little hot fat, and keep them moving. The word is French for “jumped”.',
    how: [
      'Heat the pan first, then the oil, then add the food.',
      'Keep it to one layer. In a full pan the food steams and doesn’t brown.',
      'Stir or toss often until it is browned.',
    ],
    notTheSame: [
      { id: 'sear', text: 'Seared food is left alone, to get a brown crust.' },
    ],
    sources: [NICHOLLS, IOWA],
  },
  {
    id: 'sear', name: 'Sear', group: 'fat',
    meaning: 'Brown the outside quickly over very high heat, for flavor and color. The inside isn’t cooked yet.',
    how: [
      'Pat the food dry and get the pan very hot, with a thin layer of oil.',
      'Put the food in and leave it alone until the bottom is brown, then turn it.',
      'Thick pieces finish cooking on lower heat or in the oven.',
    ],
    notTheSame: [
      { id: 'saute', text: 'Sautéed food is in small pieces and keeps moving.' },
    ],
    sources: [NICHOLLS, MINNESOTA],
  },
  {
    id: 'deglaze', name: 'Deglaze', group: 'mixing',
    meaning: 'Add liquid to a hot pan to loosen the brown bits on the bottom. They are full of flavor.',
    how: [
      'Take the food out and pour off extra fat.',
      'Add a small splash of wine, stock or water. It will hiss and steam.',
      'Scrape the bottom with a wooden spoon until the bits come loose. This is the base of your sauce.',
    ],
    sources: [IOWA],
  },
  {
    id: 'fold', name: 'Fold', group: 'mixing',
    meaning: 'Mix very gently, so the air stays in. Mostly for whipped cream or beaten egg whites.',
    how: [
      'Put the light mixture on top of the heavy one.',
      'Cut down through the middle with a spatula, go along the bottom and bring it up over the top.',
      'Turn the bowl a quarter and repeat. Stop as soon as it is mixed.',
    ],
    sources: [IOWA, MINNESOTA],
  },
]

const BY_ID = new Map(TECHNIQUES.map((t) => [t.id, t]))

export function techniqueById(id) {
  return BY_ID.get(id) ?? null
}
