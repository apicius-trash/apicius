// @vitest-environment node
// Protein swaps (docs/adr/0010): the prompt for Gemini and the check of its reply.
import { describe, it, expect } from 'vitest'
import { swapPrompt, checkSwapOptions } from '../../supabase/functions/_shared/swapOptions.ts'

const recipe = {
  name: 'Chicken Pho', cuisine: 'Vietnamese', protein_source: 'Chicken', servings: 2,
  ingredients: [
    { name: 'Chicken thighs', quantity: 300, unit: 'g', preparation: 'sliced' },
    { name: 'Chicken stock', quantity: 1, unit: 'l', preparation: null },
    { name: 'Fish sauce', quantity: 1, unit: 'tbsp', preparation: null },
  ],
  steps: ['Simmer the stock.', 'Poach the chicken.'],
}
const NAMES = recipe.ingredients.map(i => i.name)

describe('swapPrompt', () => {
  it('quotes the exact ingredient names and lists the steps', () => {
    const p = swapPrompt(recipe, 'to_vegetarian')
    expect(p).toContain('"Chicken stock": 1 l Chicken stock')
    expect(p).toContain('1. Simmer the stock.')
    expect(p).toContain('Chicken Pho (Vietnamese), serves 2')
  })

  it('asks for a vegetarian dish with every shared ingredient changed, and a vegetarian shared base in half & half', () => {
    const p = swapPrompt(recipe, 'to_vegetarian')
    expect(p).toMatch(/VEGETARIAN/)
    expect(p).toMatch(/Every non-vegetarian shared ingredient MUST get a shared change/)
    expect(p).toMatch(/shared ingredients are the vegetarian version for everyone/)
  })

  it('going to meat, keeps the shared base vegetarian in half & half', () => {
    const p = swapPrompt({ ...recipe, protein_source: 'Vegetarian' }, 'to_meat')
    expect(p).toMatch(/add MEAT, POULTRY OR FISH/)
    expect(p).toMatch(/shared ingredients stay vegetarian for everyone/)
    expect(p).not.toMatch(/MUST get a shared change/)
  })

  it('names options to avoid when asked for other options', () => {
    expect(swapPrompt(recipe, 'to_vegetarian', ['Tofu instead of chicken'])).toContain('Do not repeat these options: Tofu instead of chicken')
  })
})

const option = (over = {}) => ({
  title: 'Tofu instead of chicken',
  summary: 'Silken tofu soaks up the broth.',
  changes: [
    { kind: 'portion', replaces: ['Chicken thighs'], add: { name: 'Firm tofu', canonical_name: 'tofu', quantity: '300', unit: 'g', preparation: 'cubed' } },
    { kind: 'shared', replaces: ['chicken stock'], add: { name: 'Vegetable stock', canonical_name: 'vegetable stock', quantity: 1, unit: 'l', preparation: null } },
  ],
  steps_all: ['Simmer the vegetable stock.', 'Add the tofu.'],
  steps_half: ['Simmer the vegetable stock.', 'Poach the chicken in one pot, warm the tofu in another.'],
  ...over,
})

describe('checkSwapOptions', () => {
  it('keeps a good option, tidying numbers and matching names to the recipe', () => {
    const [o] = checkSwapOptions({ options: [option()] }, NAMES)
    expect(o.title).toBe('Tofu instead of chicken')
    expect(o.changes[0].add.quantity).toBe(300)
    expect(o.changes[1].replaces).toEqual(['Chicken stock'])
    expect(o.steps_half).toHaveLength(2)
  })

  it('removes links, markup and hidden characters from every text (ADR 0016)', () => {
    const [o] = checkSwapOptions({ options: [option({
      title: '<b>Tofu</b> instead of chicken https://spam.example',
      summary: 'Silken tofu‮ soaks up the broth. www.spam.example',
      changes: [{ kind: 'portion', replaces: ['Chicken thighs'], add: { name: 'Firm tofu <script>alert(1)</script>', canonical_name: 'tofu', quantity: 300, unit: 'g', preparation: '<i>cubed</i>' } }],
      steps_all: ['Simmer the stock. javascript:alert(1)', 'https://spam.example'],
      steps_half: ['<b>Simmer</b> the stock.'],
    })] }, NAMES)
    expect(o.title).toBe('Tofu instead of chicken')
    expect(o.summary).toBe('Silken tofu soaks up the broth.')
    expect(o.changes[0].add).toMatchObject({ name: 'Firm tofu', preparation: 'cubed' })
    expect(o.steps_all).toEqual(['Simmer the stock.'])
    expect(o.steps_half).toEqual(['Simmer the stock.'])
  })

  it('drops a change that names an ingredient the recipe does not have', () => {
    const [o] = checkSwapOptions({ options: [option({ changes: [...option().changes, { kind: 'portion', replaces: ['Beef'], add: { name: 'Seitan' } }] })] }, NAMES)
    expect(o.changes).toHaveLength(2)
  })

  it('keeps add-only and remove-only changes, drops empty ones and unknown kinds', () => {
    const [o] = checkSwapOptions({ options: [option({ changes: [
      { kind: 'portion', replaces: [], add: { name: 'Edamame', quantity: 100, unit: 'g' } },
      { kind: 'shared', replaces: ['Fish sauce'], add: null },
      { kind: 'portion', replaces: [], add: null },
      { kind: 'garnish', replaces: ['Fish sauce'], add: null },
    ] })] }, NAMES)
    expect(o.changes.map(c => c.kind)).toEqual(['portion', 'shared'])
    expect(o.changes[0].add).toEqual({ name: 'Edamame', canonical_name: null, quantity: 100, unit: 'g', preparation: null, weight_g: null })
  })

  it('drops options without a title or without usable changes, and keeps at most 4', () => {
    const many = Array.from({ length: 6 }, (_, i) => option({ title: `Option ${i}` }))
    expect(checkSwapOptions({ options: [option({ title: '' }), option({ changes: [] }), ...many] }, NAMES).map(o => o.title))
      .toEqual(['Option 0', 'Option 1', 'Option 2', 'Option 3'])
  })

  it('gives [] for a reply that is not what was asked', () => {
    expect(checkSwapOptions(null, NAMES)).toEqual([])
    expect(checkSwapOptions({ options: 'nope' }, NAMES)).toEqual([])
  })

  it('cuts long text to size', () => {
    const [o] = checkSwapOptions({ options: [option({ title: 'x'.repeat(200), summary: 'y'.repeat(500) })] }, NAMES)
    expect(o.title).toHaveLength(80)
    expect(o.summary).toHaveLength(300)
  })
})

// --- Vegan swaps (docs/adr/0027) ---

describe('swapPrompt for vegan and pair families', () => {
  it('to vegan: no animal products at all, every non-vegan shared ingredient changed, vegan base in half & half', () => {
    const p = swapPrompt(recipe, 'to_vegan', [], 'meat')
    expect(p).toMatch(/VEGAN/)
    expect(p).toMatch(/no meat, poultry, fish or seafood, dairy, eggs, honey, gelatine/)
    expect(p).toMatch(/Every non-vegan shared ingredient MUST get a shared change/)
    expect(p).toMatch(/shared ingredients are the vegan version for everyone/)
  })

  it('says which diet the recipe is now', () => {
    expect(swapPrompt({ ...recipe, protein_source: 'Vegetarian' }, 'to_vegan', [], 'vegetarian')).toMatch(/currently vegetarian/)
    expect(swapPrompt(recipe, 'to_vegan', [], 'meat')).toMatch(/currently meat/)
  })

  it('going to meat from a vegan recipe keeps the shared base vegan in half & half', () => {
    const p = swapPrompt({ ...recipe, protein_source: 'Vegetarian' }, 'to_meat', [], 'vegan')
    expect(p).toMatch(/shared ingredients stay vegan for everyone/)
  })

  it('a pair asks for the dish cooked two ways at once, with a replacement for each half', () => {
    const p = swapPrompt(recipe, 'mixed_vegetarian_vegan', [], 'meat')
    expect(p).toMatch(/half the servings vegetarian and half vegan/i)
    expect(p).toContain('"add_strict"')
    expect(p).toMatch(/shared ingredients are the vegan version for everyone/)
    expect(p).toContain('"steps_half"')
    expect(p).not.toContain('"steps_all": the whole recipe')
  })

  it('every family also asks for the weight of each added ingredient, with the shared weight rules', () => {
    for (const family of ['to_vegetarian', 'to_meat', 'to_vegan', 'mixed_vegetarian_vegan', 'mixed_meat_vegan', 'mixed_meat_vegetarian']) {
      const p = swapPrompt(recipe, family, [], 'meat')
      expect(p).toContain('"weight_g"')
      expect(p).toContain('WEIGHT ESTIMATES')
    }
  })
})

describe('checkSwapOptions weights and pairs', () => {
  const withAdd = (add, extra = {}) => ({ options: [option({ changes: [{ kind: 'portion', replaces: ['Chicken thighs'], add, ...extra }] })] })

  it('keeps a usable weight_g on an added ingredient, even sent as text', () => {
    expect(checkSwapOptions(withAdd({ name: 'Tofu', weight_g: 300 }), NAMES)[0].changes[0].add.weight_g).toBe(300)
    expect(checkSwapOptions(withAdd({ name: 'Tofu', weight_g: '125.5' }), NAMES)[0].changes[0].add.weight_g).toBe(125.5)
  })

  it('turns a weight that is zero, negative, over 50,000 g, text or missing into null', () => {
    for (const weight_g of [0, -5, 50001, 'lots', undefined, null]) {
      expect(checkSwapOptions(withAdd({ name: 'Tofu', weight_g }), NAMES)[0].changes[0].add.weight_g).toBeNull()
    }
  })

  it('a pair family keeps add_strict, checked like add', () => {
    const reply = withAdd(
      { name: 'Halloumi', quantity: 400, unit: 'g', weight_g: 400 },
      { add_strict: { name: 'Firm tofu', canonical_name: 'tofu', quantity: '300', unit: 'g', preparation: null, weight_g: 300 } },
    )
    const [o] = checkSwapOptions(reply, NAMES, 'mixed_vegetarian_vegan')
    expect(o.changes[0].add).toMatchObject({ name: 'Halloumi', weight_g: 400 })
    expect(o.changes[0].add_strict).toEqual({ name: 'Firm tofu', canonical_name: 'tofu', quantity: 300, unit: 'g', preparation: null, weight_g: 300 })
  })

  it('a pair change may have only add_strict, but still needs something to do', () => {
    const only = checkSwapOptions({ options: [option({ changes: [{ kind: 'portion', replaces: ['Chicken thighs'], add: null, add_strict: { name: 'Firm tofu' } }] })] }, NAMES, 'mixed_meat_vegan')
    expect(only[0].changes).toHaveLength(1)
    const nothing = checkSwapOptions({ options: [option({ changes: [{ kind: 'portion', replaces: [], add: null, add_strict: null }] })] }, NAMES, 'mixed_meat_vegan')
    expect(nothing).toEqual([])
  })

  it('add_strict is ignored outside the pair families', () => {
    const reply = withAdd({ name: 'Halloumi' }, { add_strict: { name: 'Firm tofu' } })
    expect('add_strict' in checkSwapOptions(reply, NAMES, 'to_vegetarian')[0].changes[0]).toBe(false)
    expect('add_strict' in checkSwapOptions(reply, NAMES)[0].changes[0]).toBe(false)
  })
})
