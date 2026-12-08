import { describe, it, expect } from 'vitest'
import { hasPdfHeader, PDFJS_SAFE_OPTIONS } from '@/lib/pdfUtils'

const bytes = (text) => new TextEncoder().encode(text)

describe('hasPdfHeader', () => {
  it('accepts a file that starts with %PDF', () => {
    expect(hasPdfHeader(bytes('%PDF-1.7\n1 0 obj'))).toBe(true)
  })
  it('accepts an ArrayBuffer too', () => {
    expect(hasPdfHeader(bytes('%PDF-1.4').buffer)).toBe(true)
  })
  it('refuses a renamed file (an image, a script, plain text)', () => {
    expect(hasPdfHeader(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(false)
    expect(hasPdfHeader(bytes('<script>alert(1)</script>'))).toBe(false)
    expect(hasPdfHeader(bytes('hello'))).toBe(false)
  })
  it('refuses a file where %PDF is not at the very start', () => {
    expect(hasPdfHeader(bytes(' %PDF-1.7'))).toBe(false)
  })
  it('refuses empty and too-short files', () => {
    expect(hasPdfHeader(new Uint8Array([]))).toBe(false)
    expect(hasPdfHeader(bytes('%PD'))).toBe(false)
  })
  it('refuses nothing at all', () => {
    expect(hasPdfHeader(null)).toBe(false)
    expect(hasPdfHeader(undefined)).toBe(false)
  })
})

describe('PDFJS_SAFE_OPTIONS', () => {
  it('turns off generated code in pdf.js (the route of a past exploit)', () => {
    expect(PDFJS_SAFE_OPTIONS.isEvalSupported).toBe(false)
  })
})
