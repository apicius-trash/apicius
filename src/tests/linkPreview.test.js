import { describe, it, expect } from 'vitest'
import { escapeHtml, previewName, previewDescription, previewTags, withPreview, isShareToken } from '@/lib/linkPreview'

const TOKEN = 'a'.repeat(64)
const ORIGIN = 'https://apicius-trash.vercel.app'

describe('escapeHtml', () => {
  it('escapes what could break out of a tag', () => {
    expect(escapeHtml(`"><script>alert('x')</script> & more`))
      .toBe('&quot;&gt;&lt;script&gt;alert(&#39;x&#39;)&lt;/script&gt; &amp; more')
  })
  it('leaves plain text and accents alone, and turns null into empty', () => {
    expect(escapeHtml('Crème brûlée')).toBe('Crème brûlée')
    expect(escapeHtml(null)).toBe('')
  })
})

describe('previewName', () => {
  it('trims and collapses spaces', () => {
    expect(previewName('  Chicken   tikka\n masala ')).toBe('Chicken tikka masala')
  })
  it('cuts a very long name with an ellipsis', () => {
    const name = previewName('x'.repeat(200))
    expect(name.length).toBeLessThanOrEqual(90)
    expect(name.endsWith('…')).toBe(true)
  })
  it('falls back to Apicius when there is no name', () => {
    expect(previewName('')).toBe('Apicius')
    expect(previewName(undefined)).toBe('Apicius')
  })
})

describe('previewDescription', () => {
  it('gives servings and times', () => {
    expect(previewDescription({ servings: 4, prep_time_minutes: 10, cook_time_minutes: 20 }))
      .toBe('Serves 4 · 10 min prep · 20 min cooking')
  })
  it('leaves out what is missing', () => {
    expect(previewDescription({ servings: 2 })).toBe('Serves 2')
    expect(previewDescription({ cook_time_minutes: 45 })).toBe('45 min cooking')
  })
  it('says so when nothing is known', () => {
    expect(previewDescription({})).toBe('A recipe shared on Apicius')
    expect(previewDescription(null)).toBe('A recipe shared on Apicius')
  })
})

describe('previewTags', () => {
  const recipe = { name: 'Lemon "zesty" chicken', servings: 4, cover_url: 'https://x.supabase.co/signed?token=secret' }

  it('has the name, the description and the address of the page', () => {
    const tags = previewTags(recipe, ORIGIN, TOKEN)
    expect(tags).toContain('<title>Lemon &quot;zesty&quot; chicken</title>')
    expect(tags).toContain('<meta property="og:title" content="Lemon &quot;zesty&quot; chicken" />')
    expect(tags).toContain('<meta property="og:description" content="Serves 4" />')
    expect(tags).toContain(`<meta property="og:url" content="${ORIGIN}/r/${TOKEN}" />`)
    expect(tags).toContain('<meta property="og:site_name" content="Apicius" />')
  })
  it('points the image at our own address, never at the signed cover link', () => {
    const tags = previewTags(recipe, ORIGIN, TOKEN)
    expect(tags).toContain(`<meta property="og:image" content="${ORIGIN}/r/${TOKEN}/image" />`)
    expect(tags).toContain('<meta name="twitter:card" content="summary_large_image" />')
    expect(tags).not.toContain('signed')
    expect(tags).not.toContain('secret')
  })
  it('leaves the image out when the recipe has no cover', () => {
    const tags = previewTags({ name: 'Soup' }, ORIGIN, TOKEN)
    expect(tags).not.toContain('og:image')
    expect(tags).toContain('<meta name="twitter:card" content="summary" />')
  })
  it('never holds a name of the sharer', () => {
    expect(previewTags({ ...recipe, shared_by: 'Chris' }, ORIGIN, TOKEN)).not.toContain('Chris')
  })
  it('strips a trailing slash from the origin', () => {
    expect(previewTags(recipe, `${ORIGIN}/`, TOKEN)).toContain(`content="${ORIGIN}/r/${TOKEN}"`)
  })
})

describe('withPreview', () => {
  const page = [
    '<!doctype html><html><head>',
    '<title>Apicius</title>',
    '<meta name="description" content="Apicius: your recipe catalogue." />',
    '<meta name="theme-color" content="#FFFFFF" />',
    '</head><body><div id="root"></div></body></html>',
  ].join('\n')
  const tags = previewTags({ name: 'Soup', servings: 2 }, ORIGIN, TOKEN)

  it('replaces the title and description and adds the preview tags in the head', () => {
    const out = withPreview(page, tags)
    expect(out).toContain('<title>Soup</title>')
    expect(out).not.toContain('<title>Apicius</title>')
    expect(out).not.toContain('your recipe catalogue')
    expect(out).toContain('<meta property="og:title" content="Soup" />')
    expect(out.indexOf('og:title')).toBeLessThan(out.indexOf('</head>'))
  })
  it('keeps the rest of the page as it was', () => {
    const out = withPreview(page, tags)
    expect(out).toContain('<meta name="theme-color" content="#FFFFFF" />')
    expect(out).toContain('<div id="root"></div>')
  })
  it('gives the page back unchanged when it has no head to put them in', () => {
    expect(withPreview('<p>hello</p>', tags)).toBe('<p>hello</p>')
  })
})

describe('isShareToken', () => {
  it('accepts 64 lowercase hex characters only', () => {
    expect(isShareToken(TOKEN)).toBe(true)
    expect(isShareToken('A'.repeat(64))).toBe(false)
    expect(isShareToken('a'.repeat(63))).toBe(false)
    expect(isShareToken('../etc/passwd')).toBe(false)
    expect(isShareToken(undefined)).toBe(false)
  })
})
