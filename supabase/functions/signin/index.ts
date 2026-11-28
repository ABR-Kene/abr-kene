// Edge Function: signin (public, verify_jwt = false)
// Sign in with a username: resolves it to the account email on the server (the email is never sent to the browser)
// and returns a session. Unknown user, wrong password and disabled account all give the same generic answer.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } })
const invalid = () => json({ error: 'invalid' }, 401)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const { username, password } = await req.json()
    const u = String(username ?? '').trim().toLowerCase()
    if (!/^[a-z0-9._-]{3,30}$/.test(u) || !password) return invalid()
    const url = Deno.env.get('SUPABASE_URL')!
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { data: p } = await admin.from('profiles').select('email, auth_user_id, is_active').eq('username', u).maybeSingle()
    if (!p?.email || !p.auth_user_id || !p.is_active) return invalid()
    const anon = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!)
    const { data, error } = await anon.auth.signInWithPassword({ email: p.email, password: String(password) })
    if (error || !data.session) return invalid()
    return json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token })
  } catch {
    return invalid()
  }
})
