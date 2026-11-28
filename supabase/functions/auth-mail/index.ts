// Edge Function: auth-mail (public, verify_jwt = false)
// "Forgot password" from the login page, sent through the hotel SMTP with the branded template.
// Always answers { ok: true } so it cannot be used to find out which emails have accounts.
// The link target comes from smtp_settings.app_url (never from the client). Throttled to one mail / 60 s per user.
// If SMTP is not configured (or sending fails) it answers { error: 'smtp' }; Supabase's own mailer is never used.
import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } })
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

function layout(name: string, url: string, appUrl: string, contact: string) {
  const html = `<!doctype html><html lang="th"><body style="margin:0;background:#f3f4f6;font-family:'Sarabun','Prompt',Tahoma,Arial,sans-serif;color:#1f2a44">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e1e5ec">
<tr><td style="background:#253668;padding:18px 24px"><span style="display:inline-block;width:30px;height:30px;line-height:30px;text-align:center;border-radius:7px;background:#cea449;color:#253668;font-weight:bold;font-size:16px">A</span>
<span style="color:#ffffff;font-size:16px;font-weight:bold;margin-left:10px;vertical-align:middle">ABR.Kene</span>
<div style="color:#c9d6e6;font-size:12px;margin-top:6px">Away Bangkok Riverside Kene</div></td></tr>
<tr><td style="padding:26px 24px 8px;font-size:15px;line-height:1.75">
<p style="margin:0 0 12px">เรียน คุณ${esc(name)}</p>
<p style="margin:0 0 18px">เราได้รับคำขอตั้งรหัสผ่านใหม่สำหรับบัญชี <b>ABR.Kene</b> ของคุณ กรุณากดปุ่มด้านล่างเพื่อกำหนดรหัสผ่านใหม่</p>
<p style="margin:0 0 18px;text-align:center"><a href="${esc(url)}" style="display:inline-block;background:#253668;color:#ffffff;text-decoration:none;font-weight:bold;padding:13px 28px;border-radius:8px;font-size:15px">ตั้งรหัสผ่านใหม่</a></p>
<p style="margin:0;font-size:13px;color:#4a5468">ลิงก์มีอายุจำกัดและใช้ได้ครั้งเดียว</p></td></tr>
<tr><td style="padding:14px 24px 22px;font-size:12px;color:#6b7280;line-height:1.7;border-top:1px solid #eef0f4">
หากปุ่มกดไม่ได้ ให้คัดลอกลิงก์นี้ไปเปิดในเบราว์เซอร์:<br><a href="${esc(url)}" style="color:#253668;word-break:break-all">${esc(url)}</a><br><br>
เปิดระบบ: <a href="${esc(appUrl)}" style="color:#253668">${esc(appUrl)}</a><br>
หากไม่ได้ร้องขอ โปรดเพิกเฉยต่ออีเมลนี้ หรือติดต่อแผนก IT: ${esc(contact)}<br>
ด้วยความเคารพ — Away Bangkok Riverside Kene</td></tr>
</table></td></tr></table></body></html>`
  const text = `เรียน คุณ${name}\n\nเราได้รับคำขอตั้งรหัสผ่านใหม่สำหรับบัญชี ABR.Kene ของคุณ\nตั้งรหัสผ่านใหม่: ${url}\n\nลิงก์มีอายุจำกัดและใช้ได้ครั้งเดียว\nเปิดระบบ: ${appUrl}\nหากไม่ได้ร้องขอ โปรดเพิกเฉย หรือติดต่อ IT: ${contact}\nด้วยความเคารพ — Away Bangkok Riverside Kene`
  return { html, text }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const body = await req.json()
    if (body.action !== 'forgot') return json({ error: 'unknown action' }, 400)
    const ident = String(body.identifier ?? body.email ?? '').trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ident) && !/^[a-z0-9._-]{3,30}$/.test(ident)) return json({ ok: true })

    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { data: s } = await admin.from('smtp_settings').select('*').eq('id', 1).maybeSingle()
    if (!s?.password) return json({ error: 'smtp' })

    const q = admin.from('profiles').select('id, full_name, email, auth_user_id, is_active, reset_requested_at')
    const { data: p } = await (ident.includes('@') ? q.ilike('email', ident) : q.eq('username', ident)).maybeSingle()
    if (!p || !p.email || !p.auth_user_id || !p.is_active) return json({ ok: true })
    if (p.reset_requested_at && Date.now() - new Date(p.reset_requested_at).getTime() < 60_000) return json({ ok: true })
    await admin.from('profiles').update({ reset_requested_at: new Date().toISOString() }).eq('id', p.id)

    const { data: link, error } = await admin.auth.admin.generateLink({ type: 'recovery', email: p.email, options: { redirectTo: s.app_url } })
    if (error || !link?.properties?.action_link) return json({ ok: true })
    const m = layout(p.full_name, link.properties.action_link, s.app_url, s.from_email)
    const client = new SMTPClient({ connection: { hostname: s.host, port: s.port, tls: s.secure, auth: { username: s.username, password: s.password } } })
    try {
      await client.send({ from: `${s.from_name} <${s.from_email}>`, to: p.email, replyTo: s.reply_to || undefined, subject: 'ตั้งรหัสผ่านใหม่ — ABR.Kene', content: m.text, html: m.html })
    } catch {
      return json({ error: 'smtp' })
    } finally {
      try { await client.close() } catch { /* ignore */ }
    }
    return json({ ok: true })
  } catch {
    return json({ ok: true })
  }
})
