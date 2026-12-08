export async function computeContentHash(arrayBuffer) {
  const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer)
  return Array.from(new Uint8Array(hashBuffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}

/** True when the file starts with the bytes "%PDF", so a renamed file is never stored or opened as a PDF. */
export function hasPdfHeader(data) {
  if (!data) return false
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
  return bytes.length >= 4 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46
}

/**
 * Options for every pdf.js getDocument() call. isEvalSupported:false stops pdf.js generating code
 * while reading fonts, the route of a past pdf.js exploit (docs/adr/0017).
 */
export const PDFJS_SAFE_OPTIONS = { isEvalSupported: false }
