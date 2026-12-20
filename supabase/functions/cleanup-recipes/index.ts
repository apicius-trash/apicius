import { createClient } from 'jsr:@supabase/supabase-js@2.120.0'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

Deno.serve(async (req) => {
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '')
  if (token !== SERVICE_ROLE_KEY) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)
  const now = new Date()
  const iso = now.toISOString()

  // 1. Failed and rejected cleanup: delete storage + DB for recipes that failed or were rejected
  // (duplicate, not a recipe, or removed by an admin: docs/adr/0017) > 48 hours ago. Flagged and
  // held recipes wait for an admin and are never cleaned up here.
  const cutoff48h = new Date(now.getTime() - 48 * 60 * 60 * 1000).toISOString()
  const { data: failedRecipes } = await supabase
    .from('recipes')
    .select('id, storage_path, cover_path, page_images, page_photos, video_path, recipe_step_images(storage_path)')
    .in('status', ['failed', 'rejected'])
    .lt('processing_completed_at', cutoff48h)

  let cleaned = 0
  for (const recipe of failedRecipes ?? []) {
    const stepPaths = (recipe.recipe_step_images ?? []).map((s: { storage_path: string }) => s.storage_path)
    const paths = [
      recipe.storage_path, recipe.cover_path, ...(recipe.page_images ?? []), ...(recipe.page_photos ?? []), ...stepPaths,
    ].filter(Boolean)
    if (paths.length > 0) {
      await supabase.storage.from('recipe-pdfs').remove(paths)
    }
    if (recipe.video_path) {
      await supabase.storage.from('recipe-videos').remove([recipe.video_path])
    }
    await supabase.from('recipes').delete().eq('id', recipe.id)
    cleaned++
  }

  // 2. Ghost pending cleanup: pending for > 30 min with no processing_started_at
  const cutoff30m = new Date(now.getTime() - 30 * 60 * 1000).toISOString()
  await supabase.from('recipes')
    .update({
      status: 'failed',
      rejection_reason: 'webhook_timeout',
      processing_completed_at: iso,
    })
    .eq('status', 'pending')
    .is('processing_started_at', null)
    .lt('created_at', cutoff30m)

  // 3. Stuck processing cleanup: processing for > 30 min without completing
  await supabase.from('recipes')
    .update({
      status: 'failed',
      rejection_reason: 'processing_timeout',
      processing_completed_at: iso,
    })
    .eq('status', 'processing')
    .lt('processing_started_at', cutoff30m)

  // 4. Leftover videos (docs/adr/0036 point 6): parse-recipe deletes a video after parsing, so one
  // still there a day later means the function died half-way. Delete the file and clear the path.
  const cutoff24h = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString()
  const { data: oldVideos } = await supabase
    .from('recipes')
    .select('id, video_path')
    .not('video_path', 'is', null)
    .lt('created_at', cutoff24h)
  let videosRemoved = 0
  for (const recipe of oldVideos ?? []) {
    const { error } = await supabase.storage.from('recipe-videos').remove([recipe.video_path])
    if (!error) {
      await supabase.from('recipes').update({ video_path: null }).eq('id', recipe.id)
      videosRemoved++
    }
  }

  return new Response(JSON.stringify({ cleaned, videosRemoved }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  })
})
