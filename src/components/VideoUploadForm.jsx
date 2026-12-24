import { useEffect, useRef, useState } from 'react'
import { Loader2, Plus, Video, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { CAPTION_MAX, CREATOR_MAX, checkVideoFile } from '../../supabase/functions/_shared/videoImport.ts'
import { clampFrameTime, defaultFrameTime, videoRecipeRow, videoTypeOf, videoUploadMessage } from '@/lib/videoUpload'
import { coverPhotoPath } from '@/lib/recipeCover'
import { captureFrame } from '@/lib/videoFrame'

// "Upload a cooking video" (docs/adr/0036): add a recipe from a saved video or screen recording
// (up to 2 minutes and 50 MB). The browser checks the file, uploads it to the private recipe-videos
// bucket in your own folder, and saves a pending recipe row with from_video and video_path; the
// webhook runs parse-recipe, which watches the video with Gemini and then deletes it. The caption
// is held on the row for seconds and then cleared by parse-recipe. When the browser can play the video,
// a scrubber picks a still of the finished dish: it is drawn on a canvas here, uploaded as the recipe's
// cover and saved with the row (the video itself is never kept).

// The length comes from the file itself; NaN when this browser can't read it (or takes over 5 seconds).
// An unreadable length does not stop the upload: only a length that was read can be too long.
function readDuration(file) {
  return new Promise((resolve) => {
    const video = document.createElement('video')
    const url = URL.createObjectURL(file)
    const done = (value) => { clearTimeout(timer); URL.revokeObjectURL(url); resolve(value) }
    const timer = setTimeout(() => done(NaN), 5000)
    video.preload = 'metadata'
    video.onloadedmetadata = () => done(video.duration)
    video.onerror = () => done(NaN)
    video.src = url
  })
}

export default function VideoUploadForm({ onClose, onAdded }) {
  const { session } = useAuth()
  const inputRef = useRef(null)
  const [file, setFile] = useState(null)
  const [fileError, setFileError] = useState('')
  const [creator, setCreator] = useState('')
  const [caption, setCaption] = useState('')
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(null) // progress text
  const [duration, setDuration] = useState(NaN) // seconds; NaN when this browser can't read it
  const [previewUrl, setPreviewUrl] = useState(null)
  const [frameAt, setFrameAt] = useState(0)
  const [useFrame, setUseFrame] = useState(true)
  // Whether the browser can give a frame from the chosen video: idle (no video), checking, ready, unavailable.
  const [pickerState, setPickerState] = useState('idle')
  const videoRef = useRef(null)

  // A local address for the chosen file, so the picker can show it; released when it changes.
  useEffect(() => {
    if (!file) { setPreviewUrl(null); setPickerState('idle'); return undefined }
    const url = URL.createObjectURL(file)
    setPreviewUrl(url)
    setPickerState('checking')
    // A video that has shown nothing after 8 seconds is treated as one this browser can't draw.
    const timer = setTimeout(() => setPickerState((state) => (state === 'checking' ? 'unavailable' : state)), 8000)
    return () => { clearTimeout(timer); URL.revokeObjectURL(url) }
  }, [file])

  // The preview video's own answers: it has a picture (and a length, if the first read missed it) or it has not.
  function onMetadata(e) {
    const video = e.currentTarget
    if (!video.videoWidth) { setPickerState('unavailable'); return }
    let start = frameAt
    if (!(Number.isFinite(duration) && duration > 0)) {
      if (!(Number.isFinite(video.duration) && video.duration > 0)) { setPickerState('unavailable'); return }
      setDuration(video.duration)
      start = defaultFrameTime(video.duration) ?? 0
      setFrameAt(start)
    }
    video.currentTime = start
  }
  function onData(e) {
    if (e.currentTarget.videoWidth > 0) setPickerState('ready')
  }

  async function choose(e) {
    const chosen = e.target.files?.[0]
    e.target.value = ''
    if (!chosen) return
    setFileError('')
    setFile(null)
    const type = videoTypeOf(chosen)
    const length = type ? await readDuration(chosen) : NaN
    const check = checkVideoFile({ type, size: chosen.size, duration: length })
    if (!check.ok) { setFileError(check.message); return }
    setDuration(length)
    setFrameAt(defaultFrameTime(length) ?? 0)
    setUseFrame(true)
    setFile(chosen)
  }

  function moveTo(value) {
    const t = clampFrameTime(value, duration)
    setFrameAt(t)
    if (videoRef.current) videoRef.current.currentTime = t
  }

  async function submit(e) {
    e.preventDefault()
    if (!file) return
    setFormError('')
    const me = session.user.id
    const made = videoRecipeRow({
      userId: me, recipeId: crypto.randomUUID(), type: videoTypeOf(file), name: file.name, creator, caption,
    })
    if (!made.ok) { setFormError(made.message); return }
    // The picked frame goes up first, as the recipe's cover. If it can't be made or uploaded the
    // recipe is still added, just without a cover.
    let coverPath = null
    const coverBucket = supabase.storage.from('recipe-pdfs')
    if (showPicker && useFrame) {
      setBusy('Saving the cover photo…')
      const blob = await captureFrame(videoRef.current).catch(() => null)
      if (blob) {
        const path = coverPhotoPath(me, crypto.randomUUID())
        const { error: coverError } = await coverBucket.upload(path, blob, { contentType: 'image/jpeg' })
        if (!coverError) coverPath = path
      }
    }
    const { row } = videoRecipeRow({
      userId: me, recipeId: made.row.id, type: videoTypeOf(file), name: file.name, creator, caption, coverPath,
    })
    setBusy('Uploading the video…')
    const bucket = supabase.storage.from('recipe-videos')
    const { error: uploadError } = await bucket.upload(row.video_path, file, { contentType: videoTypeOf(file), upsert: false })
    if (uploadError) {
      if (coverPath) await coverBucket.remove([coverPath])
      setBusy(null)
      toast.error(videoUploadMessage(uploadError.message))
      return
    }
    setBusy('Saving the recipe…')
    const { error } = await supabase.from('recipes').insert(row)
    if (error) {
      await bucket.remove([row.video_path])
      if (coverPath) await coverBucket.remove([coverPath])
      setBusy(null)
      toast.error(videoUploadMessage(error.message))
      return
    }
    setBusy(null)
    toast.success('Watching your video… it appears in the gallery in a few minutes.')
    onAdded?.()
    onClose()
  }

  const showPicker = Boolean(file && previewUrl && pickerState === 'ready' && Number.isFinite(duration) && duration > 0)

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 pt-16" onClick={busy ? undefined : onClose}>
      <form
        onSubmit={submit}
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-[560px] flex-col gap-4 rounded-[22px] border border-border bg-card p-6 text-card-foreground shadow-xl"
        aria-labelledby="video-form-title"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="video-form-title" className="text-[22px] font-bold">Add a recipe from a cooking video</h2>
          <button type="button" onClick={onClose} disabled={Boolean(busy)} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-accent">
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="text-[13px] text-muted-foreground">
          Choose a video you saved: an MP4, MOV or WebM of up to 2 minutes and 50 MB. Gemini watches and listens to it and writes
          the recipe. Amounts it has to guess are marked with a ~ so you can correct them. The video is deleted once the recipe
          is made; only the recipe and the still you pick for its cover are kept.
        </p>

        <input ref={inputRef} type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm" className="hidden" onChange={choose} />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" onClick={() => inputRef.current?.click()} disabled={Boolean(busy)} className="h-11 w-fit rounded-full px-4 font-semibold">
            <Plus className="h-4 w-4" /> {file ? 'Choose another video' : 'Choose a video'}
          </Button>
          {file && <span className="min-w-0 truncate text-sm">{file.name} · {(file.size / (1024 * 1024)).toFixed(1)} MB</span>}
        </div>
        {fileError && <p className="text-sm text-destructive" role="alert">{fileError}</p>}

        {file && previewUrl && (
          <div className="flex flex-col gap-2">
            <video
              ref={videoRef}
              src={previewUrl}
              muted
              playsInline
              preload="auto"
              className={pickerState === 'unavailable' ? 'hidden' : 'max-h-[320px] min-h-24 w-full rounded-xl bg-black object-contain'}
              onLoadedMetadata={onMetadata}
              onLoadedData={onData}
              onError={() => setPickerState('unavailable')}
            />
            {pickerState === 'checking' && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                <Loader2 className="h-4 w-4 animate-spin" /> Checking for a cover photo…
              </p>
            )}
            {pickerState === 'unavailable' && (
              <p className="text-sm text-muted-foreground" role="status">
                This browser can&apos;t show a frame from this video, so the recipe will have no cover photo. You can add one from the
                recipe afterwards.
              </p>
            )}
            {showPicker && (
              <>
                <label className="flex flex-col gap-1.5 text-sm font-semibold">
                  Pick a still of the finished dish for the cover photo
                  <input
                    type="range"
                    min={0}
                    max={duration}
                    step={0.1}
                    value={frameAt}
                    onChange={(e) => moveTo(e.target.value)}
                    disabled={Boolean(busy) || !useFrame}
                    aria-label="Frame to use as the cover photo"
                    className="w-full"
                  />
                </label>
                <label className="flex min-h-11 items-center gap-2 text-sm">
                  <input type="checkbox" checked={useFrame} onChange={(e) => setUseFrame(e.target.checked)} disabled={Boolean(busy)} className="h-4 w-4" />
                  Use this frame as the cover photo
                </label>
              </>
            )}
          </div>
        )}

        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Creator (optional)
          <input
            value={creator}
            onChange={(e) => setCreator(e.target.value)}
            maxLength={CREATOR_MAX}
            placeholder="A name or a handle, like @nina.cooks"
            className="h-11 rounded-xl border border-input bg-card px-3 text-base font-normal outline-none focus:ring-2 focus:ring-ring"
          />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Caption (optional)
          <textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            maxLength={CAPTION_MAX}
            rows={5}
            placeholder="Paste the post's caption if the recipe is written there"
            className="rounded-xl border border-input bg-card p-3 text-base font-normal outline-none focus:ring-2 focus:ring-ring"
          />
        </label>
        {formError && <p className="text-sm text-destructive" role="alert">{formError}</p>}

        <p className="text-[13px] text-muted-foreground">Only upload videos you&apos;re allowed to use.</p>

        {busy && <p className="flex items-center gap-2 text-sm" role="status"><Loader2 className="h-4 w-4 animate-spin" />{busy}</p>}

        <div className="flex gap-2">
          <Button type="submit" disabled={!file || Boolean(busy)} className="h-11 rounded-full px-5 font-semibold">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Video className="h-4 w-4" />} Add recipe
          </Button>
          <Button type="button" variant="ghost" onClick={onClose} disabled={Boolean(busy)} className="h-11 rounded-full px-5">Cancel</Button>
        </div>
      </form>
    </div>
  )
}
