import { describe, it, expect } from 'vitest'
import { AISLES, aisleFor, groupByAisle, remindersLines } from '@/lib/aisles'

describe('AISLES', () => {
  it('lists the aisles in shop-walking order, with Household and Other last', () => {
    expect(AISLES).toEqual(['Produce', 'Meat & fish', 'Dairy & eggs', 'Bakery', 'Pantry', 'Herbs & spices', 'Household', 'Other'])
  })
})

describe('aisleFor', () => {
  const cases = {
    Produce: [
      'spinach', 'zucchini', 'button mushrooms', 'grape tomatoes', 'red onion', 'yellow onion', 'lemon', 'carrot',
      'celery', 'parsley', 'cilantro', 'green herb blend', 'corn on the cob', 'garlic', 'ginger', 'scallions',
      'bell pepper', 'green beans', 'eggplant', 'sweet potatoes', 'avocado', 'kale',
    ],
    'Meat & fish': ['chicken thighs', 'chicken breast', 'ground beef', 'steak', 'pork sausage', 'shrimp', 'salmon fillets', 'bacon'],
    'Dairy & eggs': ['feta cheese', 'parmesan cheese', 'grilling cheese', 'sour cream', 'butter', 'milk', 'eggs', 'egg', 'ricotta', 'greek yogurt', 'cream cheese'],
    Bakery: ['demi-baguette', 'flour tortillas', 'naan', 'pita', 'ciabatta roll', 'brioche buns'],
    Pantry: [
      'arborio rice', 'cannellini beans', 'kidney beans', 'chickpeas', 'crushed tomatoes', 'tomato paste',
      'mushroom stock concentrate', 'veggie stock concentrate', 'chicken stock concentrate', 'pho stock concentrate',
      'miso sauce concentrate', 'hoisin sauce', 'soy sauce', 'chili crisp', 'basil oil', 'olive oil', 'coconut milk',
      'israeli couscous', 'pearl couscous', 'ramen noodles', 'egg noodles', 'pistachios', 'peanut butter',
      'panko breadcrumbs', 'honey', 'red wine vinegar', 'butter beans',
    ],
    'Herbs & spices': ['garlic powder', 'chili flakes', 'red pepper flakes', 'italian seasoning', 'smoked paprika', 'ground cumin', 'dried oregano', 'salt', 'black pepper'],
  }

  for (const [aisle, names] of Object.entries(cases)) {
    it(`puts ${names.length} ingredients in ${aisle}`, () => {
      for (const name of names) expect([name, aisleFor(name)]).toEqual([name, aisle])
    })
  }

  // Staples are named by the household, not by a recipe card: fruit by variety, brand
  // names, non-food. These are the names from the first household's staples.
  const stapleCases = {
    Produce: ['Fuji apples', 'Pink Lady apples', 'Blueberries', 'Bananas', 'Onions', 'Garlic', 'Cilantro', 'strawberries', 'raspberry'],
    'Dairy & eggs': ['Large eggs', 'Cheddar', 'Port Salut', 'gruyère', 'camembert'],
    Pantry: ['Fruit & nut muesli', 'Doritos', 'Crushed flax seed', 'Sunflower seeds', 'Pumpkin seeds', 'granola', 'potato chips', 'popcorn'],
    Household: [
      'Nalys Blitz huishoudrol', 'Sponges', 'Ariel Color detergent', 'paper towels', 'kitchen roll', 'toilet paper',
      'dish soap', 'dishwasher tablets', 'trash bags', 'aluminium foil', 'baking paper',
    ],
  }

  for (const [aisle, names] of Object.entries(stapleCases)) {
    it(`puts ${names.length} staple names in ${aisle}`, () => {
      for (const name of names) expect([name, aisleFor(name)]).toEqual([name, aisle])
    })
  }

  it('knows the Dutch onion names AH uses for staples', () => {
    for (const name of ['AH Gele uien', 'AH Rode uien', 'Ui', 'AH Sjalotten', 'sjalot', 'AH Bosui']) {
      expect([name, aisleFor(name)]).toEqual([name, 'Produce'])
    }
  })

  it('knows the Dutch names for bananas and rice', () => {
    for (const name of ['AH Biologisch Fairtrade bananen', 'Bio Fairtrade bananen', 'AH Banaan']) {
      expect([name, aisleFor(name)]).toEqual([name, 'Produce'])
    }
    for (const name of ['AH Langkorrel rijst', 'AH Basmati rijst', 'AH Pandan rijst']) {
      expect([name, aisleFor(name)]).toEqual([name, 'Pantry'])
    }
  })

  it('does not read "ui" inside other words as an onion', () => {
    expect(aisleFor('AH Fruit & nut muesli')).toBe('Pantry')
    expect(aisleFor('quinoa')).toBe('Pantry')
  })

  it('keeps food that only sounds like a household item where it was', () => {
    expect(aisleFor('ciabatta roll')).toBe('Bakery')
    expect(aisleFor('spring roll wrappers')).toBe('Bakery')
    expect(aisleFor('rice paper')).toBe('Pantry')
  })

  it('ignores case, extra spaces and preparation words', () => {
    expect(aisleFor('  Cannellini Beans, rinsed and drained ')).toBe('Pantry')
    expect(aisleFor('ONION, peeled and diced')).toBe('Produce')
  })

  it('puts unknown or empty names in Other', () => {
    for (const name of ['wonton wrappers', '', null, undefined]) expect(aisleFor(name)).toBe('Other')
  })
})

// A cut or fish written without the animal ("ribs", not "pork ribs") is still Meat & fish (25 Dec 2026: "ribs" landed in Other).
describe('aisleFor: cuts and fish named on their own', () => {
  const words = [
    'ribs', 'brisket', 'roast', 'chops', 'loin', 'tenderloin', 'ribeye', 'sirloin', 'fillets', 'thighs', 'drumsticks',
    'wings', 'breasts', 'shank', 'oxtail', 'venison', 'rabbit', 'mutton', 'meatballs', 'pepperoni', 'kielbasa',
    'trout', 'sea bass', 'bass', 'halibut', 'snapper', 'swordfish', 'herring', 'mackerel', 'sardines', 'anchovies',
    'squid', 'calamari', 'octopus', 'lobster', 'oysters', 'clams',
  ]
  it.each(words)('puts %s in Meat & fish', (word) => {
    expect(aisleFor(word)).toBe('Meat & fish')
  })

  it('still puts words that only share a part of them where they were', () => {
    expect(aisleFor('celery ribs')).toBe('Produce')
    expect(aisleFor('celery rib, sliced')).toBe('Produce')
    expect(aisleFor('goat cheese')).toBe('Dairy & eggs')
    expect(aisleFor('anchovy paste')).toBe('Pantry')
    expect(aisleFor('roasted red peppers')).toBe('Produce')
    expect(aisleFor('chopped tomatoes')).toBe('Produce')
    expect(aisleFor('oyster mushrooms')).toBe('Produce')
    expect(aisleFor('fish sauce')).toBe('Pantry')
  })
})

describe('groupByAisle', () => {
  const items = [
    { name: 'spinach' },
    { name: 'garlic powder' },
    { name: 'feta cheese' },
    { name: 'mystery item' },
    { name: 'zucchini' },
  ]

  it('returns only the aisles that have items, in AISLES order, keeping item order within each', () => {
    expect(groupByAisle(items)).toEqual([
      { aisle: 'Produce', items: [{ name: 'spinach' }, { name: 'zucchini' }] },
      { aisle: 'Dairy & eggs', items: [{ name: 'feta cheese' }] },
      { aisle: 'Herbs & spices', items: [{ name: 'garlic powder' }] },
      { aisle: 'Other', items: [{ name: 'mystery item' }] },
    ])
  })

  it('returns an empty list for no items', () => {
    expect(groupByAisle([])).toEqual([])
  })
})

// "Copy for Reminders" copies the list as the shopping list shows it: an aisle heading, then that aisle's items.
describe('remindersLines', () => {
  const items = [
    { name: 'feta cheese', line: 'feta cheese (200 g)' },
    { name: 'spinach', line: 'spinach' },
    { name: 'mystery item', line: 'mystery item (1)' },
    { name: 'garlic powder', line: 'garlic powder' },
    { name: 'zucchini', line: 'zucchini (2)' },
  ]
  const lineFor = (item) => item.line

  it('puts each aisle heading before its items, aisle by aisle, keeping item order within an aisle', () => {
    expect(remindersLines(items, lineFor)).toEqual([
      'Produce', 'spinach', 'zucchini (2)',
      'Dairy & eggs', 'feta cheese (200 g)',
      'Herbs & spices', 'garlic powder',
      'Other', 'mystery item (1)',
    ])
  })

  it('leaves out aisles with nothing to buy', () => {
    expect(remindersLines([items[1]], lineFor)).toEqual(['Produce', 'spinach'])
  })

  it('uses the given way of reading a name to choose the aisle', () => {
    const rows = [{ label: 'feta cheese' }, { label: 'spinach' }]
    expect(remindersLines(rows, (r) => r.label, (r) => r.label)).toEqual(['Produce', 'spinach', 'Dairy & eggs', 'feta cheese'])
  })

  it('does not change the list it is given', () => {
    const copy = [...items]
    remindersLines(items, lineFor)
    expect(items).toEqual(copy)
  })

  it('returns an empty list for no items', () => {
    expect(remindersLines([], lineFor)).toEqual([])
  })
})
