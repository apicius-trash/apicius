// "Upload a cooking video" cover frame (docs/adr/0036): drawing the frame the person picked on a
// canvas and encoding it as a JPEG. Browser only (video and canvas), so not unit-tested; the pure
// parts (where the picker opens, keeping the time in range, the cover path) are in videoUpload.js.

const LONGEST = 1600
const QUALITY = 0.85

/** Resolves once the video has finished moving to the time it was set to. */
function settled(video) {
  if (!video.seeking) return Promise.resolve()
  return new Promise((resolve) => video.addEventListener('seeked', () => resolve(), { once: true }))
}

/**
 * The video's current frame as a JPEG Blob (longest side at most 1600 px), or null when the
 * browser has no picture to draw (a codec it cannot decode). Drawing on a canvas keeps no metadata.
 */
export async function captureFrame(video) {
  if (!video || !video.videoWidth || !video.videoHeight) return null
  await settled(video)
  const scale = Math.min(1, LONGEST / Math.max(video.videoWidth, video.videoHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale))
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale))
  canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve) => canvas.toBlob((blob) => resolve(blob), 'image/jpeg', QUALITY))
}
