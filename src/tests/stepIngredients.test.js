// Finding the recipe's ingredients inside step text, to color them (docs/adr/0025).
// Cautious on purpose: a missed name is better than a wrong highlight.
import { describe, it, expect } from 'vitest'
import { markIngredients, ingredientColorKey } from '@/lib/stepIngredients'

const ing = (name, canonical_name = null) => ({ name, canonical_name })

// The ingredient list of "Pork Chili 'n' Cheese Stuffed Poblanos" (HelloFresh).
const poblano = ing('Poblano Pepper')
const onion = ing('Yellow Onion')
const beans = ing('Black Beans')
const pork = ing('Ground Pork')
const paste = ing('Tomato Paste')
const cheddar = ing('White Cheddar Cheese (Contains: Milk)')
const roma = ing('Roma Tomato')
const lime = ing('Lime')
const crema = ing('Smoky Red Pepper Crema (Contains: Milk, Soy)')
const spice = ing('Southwest Spice Blend')
const stock = ing('Chicken Stock Concentrate')
const hot = ing('Hot Sauce')
const recipe = [poblano, onion, beans, pork, paste, cheddar, roma, lime, crema, spice, stock, hot]

// The highlighted parts of a step as [text, ingredient] pairs.
const found = (step, ingredients = recipe) =>
  markIngredients(step, ingredients).filter(s => s.ingredient).map(s => [s.text, s.ingredient])

describe('markIngredients: the shape', () => {
  it('splits the step into pieces that join back into exactly the same text', () => {
    const step = 'Heat 2 tablespoons oil over medium-high heat ({{temp:425F}}), then add the onion and 1½ cups beans.'
    expect(markIngredients(step, recipe).map(s => s.text).join('')).toBe(step)
  })

  it('gives one plain piece when nothing is found, and nothing for an empty step', () => {
    expect(markIngredients('Stir well.', recipe)).toEqual([{ text: 'Stir well.' }])
    expect(markIngredients('', recipe)).toEqual([])
    expect(markIngredients(null, recipe)).toEqual([])
  })

  it('gives one plain piece when there are no ingredients', () => {
    expect(markIngredients('Add the onion.', [])).toEqual([{ text: 'Add the onion.' }])
    expect(markIngredients('Add the onion.', null)).toEqual([{ text: 'Add the onion.' }])
  })

  it('points at the ingredient object it was given', () => {
    const [piece] = markIngredients('onion', recipe).filter(s => s.ingredient)
    expect(piece.ingredient).toBe(onion)
  })
})

describe('markIngredients: the whole name', () => {
  it('finds the full name, in any letter case, with only that part highlighted', () => {
    expect(found('Drain the BLACK BEANS well.')).toEqual([['BLACK BEANS', beans]])
    expect(markIngredients('Drain the black beans well.', recipe)).toEqual([
      { text: 'Drain the ' }, { text: 'black beans', ingredient: beans }, { text: ' well.' },
    ])
  })

  it('allows a plural: peppers, tomatoes, limes', () => {
    expect(found('Halve the poblano peppers.')).toEqual([['poblano peppers', poblano]])
    expect(found('Squeeze the limes.')).toEqual([['limes', lime]])
    expect(found('Chop the tomatoes.', [ing('Tomato')])).toEqual([['tomatoes', expect.anything()]])
    expect(found('Peel the peaches.', [ing('Peach')])).toEqual([['peaches', expect.anything()]])
  })

  it('drops what is in brackets or after a comma from the name first', () => {
    expect(found('Sprinkle the white cheddar cheese on top.')).toEqual([['white cheddar cheese', cheddar]])
    expect(found('Mince the garlic.', [ing('Garlic, minced')])).toEqual([['garlic', expect.anything()]])
  })

  it('also finds the canonical name', () => {
    const scallions = ing('Scallions', 'green onion')
    expect(found('Slice the green onions thinly.', [scallions])).toEqual([['green onions', scallions]])
  })

  it('matches whole words only', () => {
    expect(found('Add a sublime sauce.')).toEqual([])
    expect(found('Pour in the limeade.')).toEqual([])
    expect(found('Serve with porkchop.')).toEqual([])
  })

  it('ignores accents', () => {
    const jalapeno = ing('Jalapeño')
    expect(found('Dice the jalapeno.', [jalapeno])).toEqual([['jalapeno', jalapeno]])
    expect(found('Dice the Jalapeño.', [ing('Jalapeno')])).toEqual([['Jalapeño', expect.anything()]])
  })
})

describe('markIngredients: a distinctive word of the name', () => {
  it('finds a word only one ingredient has: poblanos, onion, cheddar, crema, beans', () => {
    expect(found('Stuff the poblanos.')).toEqual([['poblanos', poblano]])
    expect(found('Cook the onion until soft.')).toEqual([['onion', onion]])
    expect(found('Top with cheddar.')).toEqual([['cheddar', cheddar]])
    expect(found('Drizzle the crema.')).toEqual([['crema', crema]])
    expect(found('Stir in the beans.')).toEqual([['beans', beans]])
    expect(found('Brown the pork.')).toEqual([['pork', pork]])
  })

  it('never counts a generic word alone: pepper, cheese, sauce, paste, spice, stock', () => {
    expect(found('Season with salt and pepper.')).toEqual([])
    expect(found('Top with cheese.')).toEqual([])
    expect(found('Add the sauce.')).toEqual([])
    expect(found('Stir in the paste.')).toEqual([])
    expect(found('Add the spice.')).toEqual([])
    expect(found('Pour in the stock.')).toEqual([])
  })

  it('never counts a color, size or form alone: yellow, black, white, red, ground, hot', () => {
    expect(found('Add the yellow bits, the black bits and the white bits.')).toEqual([])
    expect(found('Grind it, then add the ground meat.')).toEqual([])
    expect(found('Keep it hot, then red.')).toEqual([])
  })

  it('does not highlight a word two ingredients share: tomato', () => {
    expect(found('Dice the tomato.')).toEqual([])
    expect(found('Dice the roma tomato.')).toEqual([['roma tomato', roma]])
    expect(found('Stir in the tomato paste.')).toEqual([['tomato paste', paste]])
    expect(found('Dice the roma.')).toEqual([['roma', roma]])
  })

  it('does not highlight "onion" when the recipe has two kinds', () => {
    const two = [ing('Yellow Onion'), ing('Green Onion')]
    expect(found('Chop the onion.', two)).toEqual([])
    expect(found('Chop the green onion.', two)).toEqual([['green onion', two[1]]])
  })
})

describe('markIngredients: several, longest, repeated', () => {
  it('finds several in one step, in order', () => {
    expect(found('Mix the black beans, ground pork and crema.')).toEqual([
      ['black beans', beans], ['ground pork', pork], ['crema', crema],
    ])
  })

  it('keeps the longest match: "chicken stock concentrate", not "chicken" or "stock"', () => {
    expect(found('Whisk in the chicken stock concentrate.')).toEqual([['chicken stock concentrate', stock]])
    expect(found('Whisk in the chicken.')).toEqual([['chicken', stock]])
  })

  it('finds the same ingredient each time it appears', () => {
    expect(found('Chop the onion. Add the onion to the pan.')).toEqual([['onion', onion], ['onion', onion]])
  })

  it('leaves amounts and units alone', () => {
    expect(found('Add 2 tablespoons crema and 1½ cups beans.')).toEqual([['crema', crema], ['beans', beans]])
  })
})

describe('markIngredients: odd input', () => {
  it('copes with ingredients with no name, or names full of regular-expression characters', () => {
    const odd = [ing(null), ing(''), ing('Mac (&) Cheese [kit] .* +?'), ing('Salt+Pepper (to taste)')]
    expect(() => markIngredients('Add the mac and salt+pepper.', odd)).not.toThrow()
  })
})

describe('ingredientColorKey (the shopping aisle decides the color)', () => {
  it('maps aisles to color keys', () => {
    expect(ingredientColorKey('Yellow Onion')).toBe('produce')
    expect(ingredientColorKey('Ground Pork')).toBe('meat')
    expect(ingredientColorKey('White Cheddar Cheese')).toBe('dairy')
    expect(ingredientColorKey('Tortillas')).toBe('bakery')
    expect(ingredientColorKey('Black Beans')).toBe('pantry')
    expect(ingredientColorKey('Southwest Spice Blend')).toBe('spice')
  })

  it('gives no color to Household and Other', () => {
    expect(ingredientColorKey('Dish soap')).toBeNull()
    expect(ingredientColorKey('Mystery thing')).toBeNull()
    expect(ingredientColorKey(null)).toBeNull()
  })
})
