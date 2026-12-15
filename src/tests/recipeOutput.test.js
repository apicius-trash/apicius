// @vitest-environment node
// Checking Gemini's recipe reply before parse-recipe saves it (prompt injection, part 1):
// the reply comes from reading an uploaded PDF or page, so it is treated like user input.
import { describe, it, expect } from 'vitest'
import {
  RECIPE_LIMITS, cleanParsedRecipe, cleanText, isPlainText, tidyTyped, escapeLike, sameSiteImage,
} from '../../supabase/functions/_shared/recipeOutput.ts'

const ingredient = (over = {}) => ({
  name: 'chicken breast', canonical_name: 'chicken', quantity: 2, unit: null, preparation: 'diced', display_order: 1, ...over,
})
const reply = (over = {}) => ({
  name: 'Korean Beef Bibimbap',
  source_name: 'HelloFresh',
  cook_time_minutes: 30,
  prep_time_minutes: 10,
  servings: 2,
  difficulty: 'Easy',
  cuisine: 'Korean',
  protein_source: 'Beef',
  nutrition_printed: { calories_kcal: 650 },
  nutrition_estimate: { calories_kcal: 640, protein_g: 35 },
  tags: ['quick', 'spicy'],
  steps: ['Cook the rice for 12 minutes.', 'Fry the beef on high heat until browned, 4–5 minutes.'],
  ingredients: [ingredient()],
  ...over,
})
const clean = (over) => cleanParsedRecipe(reply(over))

describe('cleanParsedRecipe', () => {
  it('keeps a normal recipe as it is', () => {
    const result = clean()
    expect(result.ok).toBe(true)
    expect(result.recipe).toEqual({ ...reply(), course: null })
  })

  it('refuses a reply that is not an object', () => {
    for (const raw of [null, undefined, 'text', 42, []]) {
      expect(cleanParsedRecipe(raw)).toEqual({ ok: false, reason: 'gemini_invalid_schema' })
    }
  })

  describe('name', () => {
    it('is required', () => {
      for (const name of [undefined, null, '', '   ', 42]) {
        expect(clean({ name })).toEqual({ ok: false, reason: 'gemini_invalid_schema' })
      }
    })

    it('is trimmed, with spaces and line breaks squeezed to one space', () => {
      expect(clean({ name: '  Beef \n\n Bibimbap ' }).recipe.name).toBe('Beef Bibimbap')
    })

    it('loses markdown asterisks (also a wildcard in the duplicate check)', () => {
      expect(clean({ name: '**Beef Bibimbap**' }).recipe.name).toBe('Beef Bibimbap')
      expect(clean({ name: '*' })).toEqual({ ok: false, reason: 'gemini_invalid_schema' })
    })

    it(`is refused when longer than ${RECIPE_LIMITS.name} characters`, () => {
      expect(clean({ name: 'a'.repeat(RECIPE_LIMITS.name) }).ok).toBe(true)
      expect(clean({ name: 'a'.repeat(RECIPE_LIMITS.name + 1) })).toEqual({ ok: false, reason: 'gemini_invalid_schema' })
    })
  })

  // Recipe text is shown to every user and also goes to shopping lists and the retailer,
  // so nothing that looks like a link or markup is saved, whatever the document said.
  describe('links are removed from every text field, the rest is kept', () => {
    it.each([
      'https://spam.example',
      'http://spam.example/x?a=1',
      'www.spam.example',
      'HTTPS://SPAM.EXAMPLE',
      'javascript:alert(1)',
      'data:text/html;base64,PHNjcmlwdD4=',
    ])('%s', (link) => {
      expect(clean({ name: `Pasta ${link}` }).recipe.name).toBe('Pasta')
      expect(clean({ cuisine: `Italian ${link}` }).recipe.cuisine).toBe('Italian')
      expect(clean({ source_name: link }).recipe.source_name).toBeNull()
      expect(clean({ tags: ['quick', link] }).recipe.tags).toEqual(['quick'])
      expect(clean({ steps: ['Boil water.', `Order more at ${link}`] }).recipe.steps).toEqual(['Boil water.', 'Order more at'])
      expect(clean({ ingredients: [ingredient({ name: `garlic ${link}`, preparation: link })] }).recipe.ingredients[0])
        .toMatchObject({ name: 'garlic', preparation: null })
    })

    it('keeps the punctuation after a link', () => {
      expect(clean({ steps: ['Use my dough (recipe at https://x.example/dough). Roll it out.'] }).recipe.steps)
        .toEqual(['Use my dough (recipe at ). Roll it out.'])
    })

    it('drops a step or ingredient that was only a link', () => {
      const { recipe } = clean({ steps: ['Boil water.', 'https://spam.example'], ingredients: [ingredient(), ingredient({ name: 'www.spam.example' })] })
      expect(recipe.steps).toEqual(['Boil water.'])
      expect(recipe.ingredients).toHaveLength(1)
    })

    it('refuses the reply when the name was only a link', () => {
      expect(clean({ name: 'https://spam.example' })).toEqual({ ok: false, reason: 'gemini_invalid_schema' })
    })

    it('leaves text that only looks a bit like one', () => {
      expect(clean({ steps: ['Heat to {{temp:200C}}. Season with salt: a pinch.'] }).recipe.steps).toEqual(['Heat to {{temp:200C}}. Season with salt: a pinch.'])
      expect(clean({ name: '100% Whole Wheat Bread' }).recipe.name).toBe('100% Whole Wheat Bread')
    })
  })

  describe('markup is removed from every text field', () => {
    it('drops script and style blocks with what is inside them', () => {
      expect(clean({ steps: ['<script>alert(1)</script>Boil water.', 'Stir.<style>body{display:none}</style>'] }).recipe.steps)
        .toEqual(['Boil water.', 'Stir.'])
    })

    it('drops other tags but keeps their text', () => {
      expect(clean({ name: '<b>Beef</b> Bibimbap' }).recipe.name).toBe('Beef Bibimbap')
      expect(clean({ ingredients: [ingredient({ name: '<img src=x onerror=alert(1)>garlic' })] }).recipe.ingredients[0].name).toBe('garlic')
      expect(clean({ tags: ['<i>quick</i>'] }).recipe.tags).toEqual(['quick'])
      expect(clean({ cuisine: '<!-- hidden -->Thai' }).recipe.cuisine).toBe('Thai')
    })

    it('leaves < and > that are not tags', () => {
      expect(clean({ steps: ['Cook for < 5 minutes, until the sauce is > half gone.'] }).recipe.steps)
        .toEqual(['Cook for < 5 minutes, until the sauce is > half gone.'])
    })

    it('refuses the reply when the name was only markup', () => {
      expect(clean({ name: '<script>alert(1)</script>' })).toEqual({ ok: false, reason: 'gemini_invalid_schema' })
    })
  })

  it('removes invisible control and text-direction characters', () => {
    expect(clean({ name: 'Pasta‮\u0000 Bake⁦' }).recipe.name).toBe('Pasta Bake')
    expect(clean({ steps: ['Boil\u0007 water.'] }).recipe.steps).toEqual(['Boil water.'])
  })

  describe('short text fields', () => {
    it('become null when empty, not text, or too long', () => {
      for (const value of ['', '  ', 7, ['x'], 'a'.repeat(RECIPE_LIMITS.shortText + 1)]) {
        const { recipe } = clean({ source_name: value, cuisine: value })
        expect(recipe.source_name).toBeNull()
        expect(recipe.cuisine).toBeNull()
      }
    })

    it('are trimmed', () => {
      expect(clean({ cuisine: ' Korean ' }).recipe.cuisine).toBe('Korean')
    })
  })

  describe('difficulty and protein_source', () => {
    it('keep only the listed values, whatever the case', () => {
      expect(clean({ difficulty: 'medium', protein_source: 'SEAFOOD' }).recipe).toMatchObject({ difficulty: 'Medium', protein_source: 'Seafood' })
    })

    it('become null otherwise', () => {
      expect(clean({ difficulty: 'Expert', protein_source: 'Lamb' }).recipe).toMatchObject({ difficulty: null, protein_source: null })
    })
  })

  describe('times and servings', () => {
    it('are whole numbers in range, from numbers or numeric text', () => {
      expect(clean({ cook_time_minutes: '25', prep_time_minutes: 9.6, servings: 4 }).recipe)
        .toMatchObject({ cook_time_minutes: 25, prep_time_minutes: 10, servings: 4 })
    })

    it('become null when out of range or unreadable', () => {
      expect(clean({ cook_time_minutes: -5, prep_time_minutes: RECIPE_LIMITS.minutes + 1, servings: 0 }).recipe)
        .toMatchObject({ cook_time_minutes: null, prep_time_minutes: null, servings: null })
      expect(clean({ cook_time_minutes: 'soon', servings: RECIPE_LIMITS.servings + 1 }).recipe)
        .toMatchObject({ cook_time_minutes: null, servings: null })
    })
  })

  describe('tags', () => {
    it('keep short text tags, trimmed, each once (any case)', () => {
      expect(clean({ tags: [' quick ', 'Quick', '', 3, 'a'.repeat(RECIPE_LIMITS.tag + 1), 'spicy'] }).recipe.tags).toEqual(['quick', 'spicy'])
    })

    it(`keep at most ${RECIPE_LIMITS.tags}`, () => {
      const tags = Array.from({ length: RECIPE_LIMITS.tags + 5 }, (_, i) => `tag${i}`)
      expect(clean({ tags }).recipe.tags).toHaveLength(RECIPE_LIMITS.tags)
    })

    it('are an empty list when missing', () => {
      expect(clean({ tags: undefined }).recipe.tags).toEqual([])
    })
  })

  describe('steps', () => {
    it('keep text steps, trimmed, without empty ones', () => {
      expect(clean({ steps: [' Boil water. ', '', 5, 'Add pasta.'] }).recipe.steps).toEqual(['Boil water.', 'Add pasta.'])
    })

    it('are an empty list when missing', () => {
      expect(clean({ steps: undefined }).recipe.steps).toEqual([])
    })

    it(`refuse the reply with more than ${RECIPE_LIMITS.steps} steps or a step over ${RECIPE_LIMITS.step} characters`, () => {
      expect(clean({ steps: Array(RECIPE_LIMITS.steps).fill('Stir.') }).ok).toBe(true)
      expect(clean({ steps: Array(RECIPE_LIMITS.steps + 1).fill('Stir.') })).toEqual({ ok: false, reason: 'gemini_invalid_schema' })
      expect(clean({ steps: ['a'.repeat(RECIPE_LIMITS.step + 1)] })).toEqual({ ok: false, reason: 'gemini_invalid_schema' })
    })
  })

  describe('ingredients', () => {
    it('need at least one with a name', () => {
      for (const ingredients of [undefined, [], [ingredient({ name: '' })], ['garlic']]) {
        expect(clean({ ingredients })).toEqual({ ok: false, reason: 'gemini_invalid_schema' })
      }
    })

    it('drop entries without a usable name, and number display_order when it is missing', () => {
      const { recipe } = clean({ ingredients: [ingredient({ name: ' ' }), ingredient({ name: ' garlic ', display_order: undefined })] })
      expect(recipe.ingredients).toEqual([ingredient({ name: 'garlic', display_order: 1 })])
    })

    it('clean each field', () => {
      const { recipe } = clean({
        ingredients: [{ name: 'flour', canonical_name: 'a'.repeat(RECIPE_LIMITS.shortText + 1), quantity: '200', unit: ' g ', preparation: 4, display_order: 2.5 }],
      })
      expect(recipe.ingredients).toEqual([{ name: 'flour', canonical_name: null, quantity: 200, unit: 'g', preparation: null, display_order: 1 }])
    })

    it('keep a quantity as a number in range, reading fractions and decimal commas written as text', () => {
      const q = (quantity) => clean({ ingredients: [ingredient({ quantity })] }).recipe.ingredients[0].quantity
      expect(q(0.75)).toBe(0.75)
      expect(q(' 1.5 ')).toBe(1.5)
      expect(q('1,5')).toBe(1.5)
      expect(q('1/2')).toBe(0.5)
      expect(q('1 1/2')).toBe(1.5)
      expect(q('½')).toBe(0.5)
      expect(q('1½')).toBe(1.5)
      expect(q('1 ¾')).toBe(1.75)
      expect(q('⅓')).toBeCloseTo(1 / 3)
      expect(q('1/0')).toBeNull()
      expect(q('2 cups')).toBeNull()
      expect(q(-1)).toBeNull()
      expect(q(RECIPE_LIMITS.quantity + 1)).toBeNull()
      expect(q(Number.NaN)).toBeNull()
    })

    it(`refuse the reply with more than ${RECIPE_LIMITS.steps} steps or a step over ${RECIPE_LIMITS.step} characters`, () => {
      expect(clean({ steps: Array(RECIPE_LIMITS.steps).fill('Stir.') }).ok).toBe(true)
      expect(clean({ steps: Array(RECIPE_LIMITS.steps + 1).fill('Stir.') })).toEqual({ ok: false, reason: 'gemini_invalid_schema' })
      expect(clean({ steps: ['a'.repeat(RECIPE_LIMITS.step + 1)] })).toEqual({ ok: false, reason: 'gemini_invalid_schema' })
    })
  })

  describe('ingredients', () => {
    it('need at least one with a name', () => {
      for (const ingredients of [undefined, [], [ingredient({ name: '' })], ['garlic']]) {
        expect(clean({ ingredients })).toEqual({ ok: false, reason: 'gemini_invalid_schema' })
      }
    })

    it('drop entries without a usable name, and number display_order when it is missing', () => {
      const { recipe } = clean({ ingredients: [ingredient({ name: ' ' }), ingredient({ name: ' garlic ', display_order: undefined })] })
      expect(recipe.ingredients).toEqual([ingredient({ name: 'garlic', display_order: 1 })])
    })

    it('clean each field', () => {
      const { recipe } = clean({
        ingredients: [{ name: 'flour', canonical_name: 'a'.repeat(RECIPE_LIMITS.shortText + 1), quantity: '200', unit: ' g ', preparation: 4, display_order: 2.5 }],
      })
      expect(recipe.ingredients).toEqual([{ name: 'flour', canonical_name: null, quantity: 200, unit: 'g', preparation: null, display_order: 1 }])
    })

    it('keep a quantity as a number in range, reading fractions and decimal commas written as text', () => {
      const q = (quantity) => clean({ ingredients: [ingredient({ quantity })] }).recipe.ingredients[0].quantity
      expect(q(0.75)).toBe(0.75)
      expect(q(' 1.5 ')).toBe(1.5)
      expect(q('1,5')).toBe(1.5)
      expect(q('1/2')).toBe(0.5)
      expect(q('1 1/2')).toBe(1.5)
      expect(q('½')).toBe(0.5)
      expect(q('1½')).toBe(1.5)
      expect(q('1 ¾')).toBe(1.75)
      expect(q('⅓')).toBeCloseTo(1 / 3)
      expect(q('1/0')).toBeNull()
      expect(q('2 cups')).toBeNull()
      expect(q(-1)).toBeNull()
      expect(q(RECIPE_LIMITS.quantity + 1)).toBeNull()
      expect(q(Number.NaN)).toBeNull()
    })

    it('reads a can size as the can size, not as a number of cans (13.4 oz can of black beans)', () => {
      const beans = (quantity, unit = 'can') => clean({ ingredients: [ingredient({ name: 'Black Beans', quantity, unit })] }).recipe.ingredients[0]
      expect(beans(13.4)).toMatchObject({ quantity: 1, unit: 'can' })
      expect(beans(14.5)).toMatchObject({ quantity: 1, unit: 'can' })
      expect(beans(15)).toMatchObject({ quantity: 1, unit: 'can' })
    })

    it('leaves real can counts alone', () => {
      const beans = (quantity, unit = 'can') => clean({ ingredients: [ingredient({ name: 'Black Beans', quantity, unit })] }).recipe.ingredients[0]
      expect(beans(1)).toMatchObject({ quantity: 1, unit: 'can' })
      expect(beans(0.5)).toMatchObject({ quantity: 0.5, unit: 'can' })
      expect(beans(2)).toMatchObject({ quantity: 2, unit: 'can' })
      expect(beans(6)).toMatchObject({ quantity: 6, unit: 'can' })
      expect(beans(13.4, 'oz')).toMatchObject({ quantity: 13.4, unit: 'oz' }) // a weight is a weight
      expect(beans(13.4, 'jar')).toMatchObject({ quantity: 13.4, unit: 'jar' }) // only cans are corrected
    })

    it(`refuse the reply with more than ${RECIPE_LIMITS.ingredients}`, () => {
      expect(clean({ ingredients: Array(RECIPE_LIMITS.ingredients).fill(ingredient()) }).ok).toBe(true)
      expect(clean({ ingredients: Array(RECIPE_LIMITS.ingredients + 1).fill(ingredient()) })).toEqual({ ok: false, reason: 'gemini_invalid_schema' })
    })

    it(`refuse the reply when a name is over ${RECIPE_LIMITS.shortText} characters`, () => {
      expect(clean({ ingredients: [ingredient({ name: 'a'.repeat(RECIPE_LIMITS.shortText + 1) })] })).toEqual({ ok: false, reason: 'gemini_invalid_schema' })
    })
  })

  it('passes the nutrition objects on unchanged (mergeNutrition checks them)', () => {
    const { recipe } = clean({ nutrition_printed: { fat_g: '12 g' }, nutrition_estimate: null })
    expect(recipe.nutrition_printed).toEqual({ fat_g: '12 g' })
    expect(recipe.nutrition_estimate).toBeNull()
  })

  it('leaves out fields it does not know', () => {
    expect(clean({ status: 'ready', uploaded_by: 'someone' }).recipe).not.toHaveProperty('status')
  })
})

// Text people type is refused (with a message) rather than cleaned; the database checks the
// same pattern on the columns (migration 20261206000006), so the two must agree.
describe('isPlainText', () => {
  it.each([
    'Lentil stew', '100% whole_wheat bread', 'Cook for < 5 minutes', 'a > b', 'Heat to {{temp:200C}}',
    'Season with salt: a pinch', 'Nutrition data: per serving', 'hot-thai-kitchen.com', 'Crème brûlée 🍮', '',
  ])('accepts %j', (text) => {
    expect(isPlainText(text)).toBe(true)
  })

  it('accepts no text at all', () => {
    expect(isPlainText(null)).toBe(true)
    expect(isPlainText(undefined)).toBe(true)
  })

  it.each([
    'see https://spam.example', 'http://spam.example', 'xhttps://spam.example', 'www.spam.example', 'WWW.SPAM.EXAMPLE',
    'javascript:alert(1)', 'data:text/html,x', 'VBScript:x', '<b>bold</b>', '</b>', '<!-- x -->', 'a<script',
    'Pasta‮bake', 'Pasta\u0007', 'zero​width', 'bom﻿',
  ])('refuses %j', (text) => {
    expect(isPlainText(text)).toBe(false)
  })
})

// Text pasted from websites or Word often carries characters nobody can see. Typed text is
// tidied silently first, so people are only ever asked to remove what they can see.
describe('tidyTyped', () => {
  it('silently removes invisible characters and turns non-breaking spaces into spaces', () => {
    expect(tidyTyped('﻿Red lentils​‎')).toBe('Red lentils')
    expect(tidyTyped('Pasta‮ bake⁦')).toBe('Pasta bake')
    expect(tidyTyped('  Lentil \n\t stew ')).toBe('Lentil stew')
  })

  it('leaves what people can see, so links and markup are still refused', () => {
    expect(tidyTyped('www.spam.example')).toBe('www.spam.example')
    expect(tidyTyped('<b>Lentils</b>')).toBe('<b>Lentils</b>')
  })

  it('keeps emoji made of joined characters', () => {
    expect(tidyTyped('Family dinner 👨‍👩‍👧')).toBe('Family dinner 👨‍👩‍👧')
  })

  it('gives text that passes isPlainText when only invisible characters were wrong', () => {
    expect(isPlainText(tidyTyped('Crème​ brûlée﻿\u0007'))).toBe(true)
  })

  it('treats anything but text as empty', () => {
    expect(tidyTyped(null)).toBe('')
    expect(tidyTyped(undefined)).toBe('')
    expect(tidyTyped(12)).toBe('12')
  })
})

describe('cleanText', () => {
  it('removes a stray < that would start a tag', () => {
    expect(cleanText('Fish <b')).toBe('Fish b')
    expect(cleanText('Cook for < 5 minutes')).toBe('Cook for < 5 minutes')
  })

  it.each([
    'Fish <b', '<<b>>c', 'xhttps://evil.example', 'a‮b', '<!-- never closed', 'javascript:alert(1)',
    '<scr<script>ipt>alert(1)</script>', 'www.www.example', 'data:text/html,<b>x</b>', '<<<!x',
  ])('always gives text that passes isPlainText: %j', (raw) => {
    expect(isPlainText(cleanText(raw))).toBe(true)
  })
})

describe('escapeLike', () => {
  it('makes % _ and \\ match only themselves', () => {
    expect(escapeLike('100% whole_wheat \\ bread')).toBe('100\\% whole\\_wheat \\\\ bread')
  })

  it('leaves ordinary names alone', () => {
    expect(escapeLike('Korean Beef Bibimbap')).toBe('Korean Beef Bibimbap')
  })
})

describe('sameSiteImage', () => {
  const page = 'https://www.example.com/recipes/pasta'

  it('keeps an https image on the same site, any subdomain', () => {
    expect(sameSiteImage('https://www.example.com/img/pasta.jpg', page)).toBe('https://www.example.com/img/pasta.jpg')
    expect(sameSiteImage('https://images.example.com/pasta.jpg', page)).toBe('https://images.example.com/pasta.jpg')
    expect(sameSiteImage('https://example.com/pasta.jpg', page)).toBe('https://example.com/pasta.jpg')
  })

  it('resolves a relative address against the page', () => {
    expect(sameSiteImage('/img/pasta.jpg', page)).toBe('https://www.example.com/img/pasta.jpg')
  })

  it('refuses another site, even one ending in the same letters', () => {
    expect(sameSiteImage('https://cdn.other.com/pasta.jpg', page)).toBeNull()
    expect(sameSiteImage('https://notexample.com/pasta.jpg', page)).toBeNull()
    expect(sameSiteImage('https://example.com.evil.net/pasta.jpg', page)).toBeNull()
  })

  it('treats two-part country endings as part of the site', () => {
    const uk = 'https://www.cooking.co.uk/pasta'
    expect(sameSiteImage('https://img.cooking.co.uk/a.jpg', uk)).toBe('https://img.cooking.co.uk/a.jpg')
    expect(sameSiteImage('https://img.other.co.uk/a.jpg', uk)).toBeNull()
  })

  it('refuses anything but https, and unreadable input', () => {
    expect(sameSiteImage('http://www.example.com/a.jpg', page)).toBeNull()
    expect(sameSiteImage('data:image/png;base64,AAAA', page)).toBeNull()
    expect(sameSiteImage(null, page)).toBeNull()
    expect(sameSiteImage(42, page)).toBeNull()
    expect(sameSiteImage('https://www.example.com/a.jpg', 'not a url')).toBeNull()
  })
})
