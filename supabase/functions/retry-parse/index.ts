import { createClient } from 'jsr:@supabase/supabase-js@2.120.0'

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  // Verify caller is authenticated
  const authHeader = req.headers.get('Authorization')
  if (!authHeader) return new Response('Unauthorized', { status: 401, headers: corsHeaders })

  const supabaseAuth = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
  })
  const { data: { user }, error: authError } = await supabaseAuth.auth.getUser()
  if (authError || !user) return new Response('Unauthorized', { status: 401, headers: corsHeaders })

  let body: { recipeId?: string }
  try {
    body = await req.json()
  } catch {
    return new Response('Bad Request', { status: 400, headers: corsHeaders })
  }

  const { recipeId } = body
  if (!recipeId) return new Response('Missing recipeId', { status: 400, headers: corsHeaders })

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY)

  const { data: recipe } = await supabase
    .from('recipes')
    .select('id, status, retry_count, uploaded_by, from_video')
    .eq('id', recipeId)
    .single()

  if (!recipe) return new Response('Not found', { status: 404, headers: corsHeaders })
  if (recipe.uploaded_by !== user.id) return new Response('Forbidden', { status: 403, headers: corsHeaders })
  if (recipe.status !== 'failed') return new Response('Recipe is not failed', { status: 400, headers: corsHeaders })
  // The video is deleted after parsing (ADR 0036), so there is nothing to read again: upload it again.
  if (recipe.from_video) return new Response('A video recipe cannot be retried; upload the video again', { status: 400, headers: corsHeaders })
  if ((recipe.retry_count ?? 0) >= 3) return new Response('Max retries exceeded', { status: 400, headers: corsHeaders })

  // Reset to pending — DB webhook will re-fire parse-recipe automatically
  await supabase.from('recipes').update({
    status: 'pending',
    processing_started_at: null,
    processing_completed_at: null,
    rejection_reason: null,
  }).eq('id', recipeId)

  return new Response(JSON.stringify({ success: true }), {
    status: 200,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
})
