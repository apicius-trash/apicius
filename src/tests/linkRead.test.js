// @vitest-environment node
// Importing a recipe from a link when our own fetch is refused: Gemini is asked to read the
// page itself, and the import only goes on if Gemini says it really opened the page. Without
// that check a blocked page (a paywall, say) gets an invented recipe built from the link's
// wording. Pure: no I/O. Uses made-up replies only.
import { describe, it, expect } from 'vitest'
import { pageWasRead, UNREAD_PAGE_RULE } from '../../supabase/functions/_shared/linkRead.ts'

const reply = (...statuses) => ({
  candidates: [{
    content: { parts: [{ text: '{}' }] },
    urlContextMetadata: {
      urlMetadata: statuses.map((s) => ({
        retrievedUrl: 'https://example.com/recipes/1-made-up-pie',
        urlRetrievalStatus: s,
      })),
    },
  }],
})

describe('pageWasRead', () => {
  it('is true when the page was retrieved', () => {
    expect(pageWasRead(reply('URL_RETRIEVAL_STATUS_SUCCESS'))).toBe(true)
  })

  it('is true when at least one page was retrieved', () => {
    expect(pageWasRead(reply('URL_RETRIEVAL_STATUS_ERROR', 'URL_RETRIEVAL_STATUS_SUCCESS'))).toBe(true)
  })

  it('is false when the retrieval failed', () => {
    expect(pageWasRead(reply('URL_RETRIEVAL_STATUS_ERROR'))).toBe(false)
  })

  it('is false when the page was judged unsafe', () => {
    expect(pageWasRead(reply('URL_RETRIEVAL_STATUS_UNSAFE'))).toBe(false)
  })

  it('is false when the status is missing or unknown', () => {
    expect(pageWasRead(reply(undefined))).toBe(false)
    expect(pageWasRead(reply('URL_RETRIEVAL_STATUS_UNSPECIFIED'))).toBe(false)
  })

  it('is false when Gemini reports no pages at all', () => {
    expect(pageWasRead(reply())).toBe(false)
    expect(pageWasRead({ candidates: [{ content: { parts: [{ text: '{}' }] } }] })).toBe(false)
  })

  it('is false for an empty or missing reply', () => {
    expect(pageWasRead({})).toBe(false)
    expect(pageWasRead(null)).toBe(false)
    expect(pageWasRead(undefined)).toBe(false)
  })

  it('also reads the snake_case spelling', () => {
    const result = {
      candidates: [{
        url_context_metadata: {
          url_metadata: [{ retrieved_url: 'https://example.com/x', url_retrieval_status: 'URL_RETRIEVAL_STATUS_SUCCESS' }],
        },
      }],
    }
    expect(pageWasRead(result)).toBe(true)
  })

  it('only looks at the first candidate', () => {
    const result = reply('URL_RETRIEVAL_STATUS_ERROR')
    result.candidates.push(reply('URL_RETRIEVAL_STATUS_SUCCESS').candidates[0])
    expect(pageWasRead(result)).toBe(false)
  })
})

describe('UNREAD_PAGE_RULE', () => {
  it('tells Gemini not to make a recipe up', () => {
    expect(UNREAD_PAGE_RULE).toMatch(/do not invent/i)
    expect(UNREAD_PAGE_RULE).toMatch(/cannot open|can't open|cannot read|can't read/i)
  })
})
