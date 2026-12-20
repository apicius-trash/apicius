import { useRef, useState } from 'react'
import { Loader2, Plus, Video, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { CAPTION_MAX, CREATOR_MAX, checkVideoFile } from '../../supabase/functions/_shared/videoImport.ts'
import { videoRecipeRow, videoTypeOf, videoUploadMessage } from '@/lib/videoUpload'

// "Upload a cooking video" (docs/adr/0036): add a recipe from a saved video or screen recording
// (up to 2 minutes and 50 MB). The browser checks the file, uploads it to the private recipe-videos
// bucket in your own folder, and saves a pending recipe row with from_video and video_path; the
// webhook runs parse-recipe, which watches the video with Gemini and then deletes it. The caption
// is held on the row for seconds and then cleared by parse-recipe.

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

  async function choose(e) {
    const chosen = e.target.files?.[0]
    e.target.value = ''
    if (!chosen) return
    setFileError('')
    setFile(null)
    const type = videoTypeOf(chosen)
    const check = checkVideoFile({ type, size: chosen.size, duration: type ? await readDuration(chosen) : NaN })
    if (!check.ok) { setFileError(check.message); return }
    setFile(chosen)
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
    const { row } = made
    setBusy('Uploading the video…')
    const bucket = supabase.storage.from('recipe-videos')
    const { error: uploadError } = await bucket.upload(row.video_path, file, { contentType: videoTypeOf(file), upsert: false })
    if (uploadError) {
      setBusy(null)
      toast.error(videoUploadMessage(uploadError.message))
      return
    }
    setBusy('Saving the recipe…')
    const { error } = await supabase.from('recipes').insert(row)
    if (error) {
      await bucket.remove([row.video_path])
      setBusy(null)
      toast.error(videoUploadMessage(error.message))
      return
    }
    setBusy(null)
    toast.success('Watching your video… it appears in the gallery in a few minutes.')
    onAdded?.()
    onClose()
  }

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
          is made; only the recipe is kept.
        </p>

        <input ref={inputRef} type="file" accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm" className="hidden" onChange={choose} />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" onClick={() => inputRef.current?.click()} disabled={Boolean(busy)} className="h-11 w-fit rounded-full px-4 font-semibold">
            <Plus className="h-4 w-4" /> {file ? 'Choose another video' : 'Choose a video'}
          </Button>
          {file && <span className="min-w-0 truncate text-sm">{file.name} · {(file.size / (1024 * 1024)).toFixed(1)} MB</span>}
        </div>
        {fileError && <p className="text-sm text-destructive" role="alert">{fileError}</p>}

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
