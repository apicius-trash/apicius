// The upload screen's pure steps for "Upload a cooking video" (docs/adr/0036): which type a file is,
// the recipe row's file name and fields, and the plain message for an upload error.
import { describe, it, expect } from 'vitest'
import { videoTypeOf, videoFilename, videoRecipeRow, videoUploadMessage } from '@/lib/videoUpload'

describe('videoTypeOf', () => {
  it('uses the type the browser gives when it is a supported one', () => {
    expect(videoTypeOf({ name: 'a.mp4', type: 'video/mp4' })).toBe('video/mp4')
    expect(videoTypeOf({ name: 'a.mov', type: 'video/quicktime' })).toBe('video/quicktime')
    expect(videoTypeOf({ name: 'a.webm', type: 'video/webm' })).toBe('video/webm')
  })

  it('reads the type from the file name when the browser gives none', () => {
    expect(videoTypeOf({ name: 'Reel.MOV', type: '' })).toBe('video/quicktime')
    expect(videoTypeOf({ name: 'x.mp4', type: '' })).toBe('video/mp4')
    expect(videoTypeOf({ name: 'x.webm' })).toBe('video/webm')
  })

  it('gives an empty type for anything else, so the file is refused', () => {
    expect(videoTypeOf({ name: 'x.avi', type: 'video/x-msvideo' })).toBe('')
    expect(videoTypeOf({ name: 'x.pdf', type: '' })).toBe('')
    expect(videoTypeOf(null)).toBe('')
  })
})

describe('videoFilename', () => {
  it('is "Cooking video - <file name>" with odd characters removed', () => {
    expect(videoFilename('nina soup.mp4')).toBe('Cooking video - nina soup.mp4')
    expect(videoFilename('Reel #4 (final)!.mov')).toBe('Cooking video - Reel 4 final.mov')
  })

  it('is just "Cooking video" when no usable name is left', () => {
    expect(videoFilename('')).toBe('Cooking video')
    expect(videoFilename('###')).toBe('Cooking video')
    expect(videoFilename(undefined)).toBe('Cooking video')
  })
})

describe('videoRecipeRow', () => {
  const base = { userId: 'u-1', recipeId: 'r-1', type: 'video/mp4', name: 'soup.mp4', creator: '', caption: '' }

  it('builds the pending recipe row for a video', () => {
    expect(videoRecipeRow(base)).toEqual({
      ok: true,
      row: {
        id: 'r-1',
        uploaded_by: 'u-1',
        filename: 'Cooking video - soup.mp4',
        from_video: true,
        video_path: 'u-1/r-1.mp4',
        video_creator: null,
        video_caption: null,
        status: 'pending',
      },
    })
  })

  it('tidies the creator and the caption it sends', () => {
    const { row } = videoRecipeRow({ ...base, creator: '  @nina.cooks ', caption: 'Soup\n\n\n\n2 onions\u200B' })
    expect(row.video_creator).toBe('@nina.cooks')
    expect(row.video_caption).toBe('Soup\n\n2 onions')
  })

  it('refuses a creator that holds a link, with the message the form shows', () => {
    const result = videoRecipeRow({ ...base, creator: 'https://example.com/nina' })
    expect(result.ok).toBe(false)
    expect(result.message).toMatch(/Remove links and code/)
  })

  it('refuses a type that is not a video the app takes', () => {
    expect(videoRecipeRow({ ...base, type: '' })).toEqual({ ok: false, message: 'Use an MP4, MOV or WebM video.' })
  })
})

describe('videoUploadMessage', () => {
  it('explains the 20-an-hour limit', () => {
    expect(videoUploadMessage('Upload rate limit exceeded')).toMatch(/20 recipes in the last hour/)
  })

  it('explains the 5-a-day video limit', () => {
    expect(videoUploadMessage('Video import limit exceeded. Maximum 5 video imports per day.')).toMatch(/5 videos today/)
  })

  it('explains a file that is too big for the bucket', () => {
    expect(videoUploadMessage('The object exceeded the maximum allowed size')).toMatch(/over 50 MB/)
  })

  it('says what went wrong for anything else', () => {
    expect(videoUploadMessage('boom')).toBe('Could not add the video: boom')
    expect(videoUploadMessage('')).toBe('Could not add the video: try again')
  })
})
