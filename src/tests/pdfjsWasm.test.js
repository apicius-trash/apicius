import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

// public/pdfjs-wasm is a copy of node_modules/pdfjs-dist/wasm that the app serves itself
// (JPEG 2000, JBIG2 and colour decoding). A copy from another pdf.js version doesn't work
// with the installed worker: JPEG 2000 photos come out blank (9 Dec 2026). So when pdfjs-dist
// is updated, copy its wasm folder over public/pdfjs-wasm.
const root = process.cwd()
const installed = join(root, 'node_modules/pdfjs-dist/wasm')
const served = join(root, 'public/pdfjs-wasm')

describe('public/pdfjs-wasm', () => {
  it('has the same decoder files as the installed pdfjs-dist', () => {
    const files = readdirSync(installed).filter(f => /\.(wasm|js)$/.test(f))
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) {
      const a = readFileSync(join(installed, file))
      const b = readFileSync(join(served, file))
      expect(b.equals(a), `${file} differs from node_modules/pdfjs-dist/wasm`).toBe(true)
    }
  })
})
