// Turns an image as pdf.js decodes it ({ width, height, kind, data }) into RGBA pixels for
// a canvas (7 Dec 2026). Used by pdfCover.js to take a PDF's dish photo whole: web pages
// saved as PDF often split the photo across a page break, so cropping one page cuts it.
// kind (pdf.js ImageKind): 1 = 1-bit grey, rows padded to whole bytes; 2 = RGB; 3 = RGBA.
// Returns null when the data is missing, too short, or of an unknown kind.
export function imageRgba(img) {
  if (!img?.data || !img.width || !img.height) return null
  const { width, height, kind, data } = img
  const n = width * height
  const out = new Uint8ClampedArray(n * 4)

  if (kind === 3) {
    if (data.length < n * 4) return null
    out.set(data.subarray(0, n * 4))
    return out
  }
  if (kind === 2) {
    if (data.length < n * 3) return null
    for (let i = 0, j = 0; i < n; i++, j += 3) {
      out[i * 4] = data[j]
      out[i * 4 + 1] = data[j + 1]
      out[i * 4 + 2] = data[j + 2]
      out[i * 4 + 3] = 255
    }
    return out
  }
  if (kind === 1) {
    const rowBytes = (width + 7) >> 3
    if (data.length < rowBytes * height) return null
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const v = (data[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0
        const i = (y * width + x) * 4
        out[i] = v
        out[i + 1] = v
        out[i + 2] = v
        out[i + 3] = 255
      }
    }
    return out
  }
  return null
}
