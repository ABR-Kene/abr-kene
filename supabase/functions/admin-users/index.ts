// Edge Function: admin-users
// Server-side account + email actions for User Management. The service-role key and the SMTP password
// never leave the server (smtp_settings has RLS on and no client policies).
// Caller must be Admin/Dev (role 1) or an HR manager (role<=3, Human Resource). SMTP settings: Admin only.
// Actions: invite | reset | set_active | get_smtp | save_smtp | test_smtp
import 'jsr:@supabase/functions-js/edge-runtime.d.ts'
import { createClient } from 'npm:@supabase/supabase-js@2'
import { SMTPClient } from 'https://deno.land/x/denomailer@1.6.0/mod.ts'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

/** Short, polite, branded mail with a button and a plain link fallback. */
function layout(o: { name: string; lead: string; button: string; url: string; note: string; account?: string; appUrl: string; contact: string }) {
  const html = `<!doctype html><html lang="th"><body style="margin:0;background:#f3f4f6;font-family:'Sarabun','Prompt',Tahoma,Arial,sans-serif;color:#1f2a44">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e1e5ec">
<tr><td style="background:#253668;padding:18px 24px"><span style="display:inline-block;width:30px;height:30px;line-height:30px;text-align:center;border-radius:7px;background:#cea449;color:#253668;font-weight:bold;font-size:16px">A</span>
<span style="color:#ffffff;font-size:16px;font-weight:bold;margin-left:10px;vertical-align:middle">ABR.Kene</span>
<div style="color:#c9d6e6;font-size:12px;margin-top:6px">Away Bangkok Riverside Kene</div></td></tr>
<tr><td style="padding:26px 24px 8px;font-size:15px;line-height:1.75">
<p style="margin:0 0 12px">เรียน คุณ${esc(o.name)}</p>
<p style="margin:0 0 18px">${o.lead}</p>
<p style="margin:0 0 18px;text-align:center"><a href="${esc(o.url)}" style="display:inline-block;background:#253668;color:#ffffff;text-decoration:none;font-weight:bold;padding:13px 28px;border-radius:8px;font-size:15px">${esc(o.button)}</a></p>
${o.account ? `<p style="margin:0 0 6px;font-size:13px;color:#4a5468">ชื่อผู้ใช้เข้าสู่ระบบ (อีเมล): <b style="color:#1f2a44">${esc(o.account)}</b></p>` : ''}
<p style="margin:0;font-size:13px;color:#4a5468">${o.note}</p></td></tr>
<tr><td style="padding:14px 24px 22px;font-size:12px;color:#6b7280;line-height:1.7;border-top:1px solid #eef0f4">
หากปุ่มกดไม่ได้ ให้คัดลอกลิงก์นี้ไปเปิดในเบราว์เซอร์:<br><a href="${esc(o.url)}" style="color:#253668;word-break:break-all">${esc(o.url)}</a><br><br>
เปิดระบบ: <a href="${esc(o.appUrl)}" style="color:#253668">${esc(o.appUrl)}</a><br>
หากไม่ได้ร้องขอ โปรดเพิกเฉยต่ออีเมลนี้ หรือติดต่อแผนก IT: ${esc(o.contact)}<br>
ด้วยความเคารพ — Away Bangkok Riverside Kene</td></tr>
</table></td></tr></table></body></html>`
  const text = `เรียน คุณ${o.name}\n\n${o.lead.replace(/<[^>]+>/g, '')}\n\n${o.button}: ${o.url}\n${o.account ? `ชื่อผู้ใช้ (อีเมล): ${o.account}\n` : ''}\n${o.note.replace(/<[^>]+>/g, '')}\n\nเปิดระบบ: ${o.appUrl}\nติดต่อ IT: ${o.contact}\nด้วยความเคารพ — Away Bangkok Riverside Kene`
  return { html, text }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: u, error: ue } = await admin.auth.getUser(token)
    if (ue || !u.user) return json({ error: 'unauthorized' }, 401)

    const { data: me } = await admin.from('profiles').select('id, role_level, department, is_active, email, full_name').eq('auth_user_id', u.user.id).maybeSingle()
    const allowed = !!me && me.is_active && (me.role_level === 1 || (me.role_level <= 3 && me.department === 'Human Resource'))
    if (!allowed) return json({ error: 'forbidden' }, 403)

    const body = await req.json()
    const getSmtp = async () => (await admin.from('smtp_settings').select('*').eq('id', 1).maybeSingle()).data

    async function send(to: string, subject: string, m: { html: string; text: string }) {
      const s = await getSmtp()
      if (!s?.password) throw new Error('ยังไม่ได้ตั้งค่าอีเมล (SMTP) — ให้ Admin ตั้งค่าที่แท็บ "ตั้งค่าอีเมล" ก่อน')
      const client = new SMTPClient({ connection: { hostname: s.host, port: s.port, tls: s.secure, auth: { username: s.username, password: s.password } } })
      try {
        await client.send({ from: `${s.from_name} <${s.from_email}>`, to, replyTo: s.reply_to || undefined, subject, content: m.text, html: m.html })
      } finally {
        try { await client.close() } catch { /* ignore */ }
      }
      return s
    }
    const appUrlOf = (r: unknown) => {
      try { const x = new URL(String(r)); return /^https?:$/.test(x.protocol) ? x.toString() : '' } catch { return '' }
    }

    // ---- SMTP settings (Admin only) ----
    if (['get_smtp', 'save_smtp', 'test_smtp'].includes(body.action)) {
      if (me.role_level !== 1) return json({ error: 'forbidden' }, 403)
      if (body.action === 'get_smtp') {
        const { password, ...rest } = (await getSmtp()) ?? {}
        return json({ settings: rest, has_password: !!password })
      }
      if (body.action === 'save_smtp') {
        const s = body.settings ?? {}
        const port = Number(s.port)
        if (!s.host || !Number.isInteger(port) || port < 1 || port > 65535 || !s.username || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s.from_email ?? '')) return json({ error: 'ข้อมูล SMTP ไม่ครบหรือไม่ถูกต้อง' }, 400)
        const row: Record<string, unknown> = {
          id: 1, host: String(s.host).trim(), port, secure: !!s.secure, username: String(s.username).trim(),
          from_email: String(s.from_email).trim(), from_name: String(s.from_name ?? '').trim() || 'Away Bangkok Riverside Kene',
          reply_to: String(s.reply_to ?? '').trim() || null, updated_at: new Date().toISOString(),
        }
        if (s.password) row.password = String(s.password)
        const { error } = await admin.from('smtp_settings').upsert(row)
        if (error) return json({ error: error.message }, 400)
        return json({ ok: true })
      }
      // test_smtp: send a sample to the caller
      const to = me.email ?? u.user.email
      if (!to) return json({ error: 'ไม่พบอีเมลของคุณ' }, 400)
      const appUrl = appUrlOf(body.redirect_to) || 'https://example.com/'
      const s = await getSmtp()
      const m = layout({ name: me.full_name, lead: 'นี่คืออีเมลทดสอบจากระบบ ABR.Kene การตั้งค่าอีเมลของโรงแรมทำงานได้ถูกต้อง', button: 'เปิดระบบ ABR.Kene', url: appUrl, note: 'ไม่ต้องดำเนินการใดๆ เพิ่มเติม', appUrl, contact: s?.from_email ?? '' })
      try { await send(to, 'ทดสอบการส่งอีเมล — ABR.Kene', m) } catch (e) { return json({ error: `ส่งไม่สำเร็จ: ${(e as Error).message}` }, 400) }
      return json({ ok: true, to })
    }

    // ---- per-user actions ----
    const { data: target } = await admin.from('profiles').select('id, email, role_level, auth_user_id, full_name').eq('id', body.profile_id).maybeSingle()
    if (!target) return json({ error: 'ไม่พบผู้ใช้' }, 404)
    if (target.role_level <= 2 && me.role_level !== 1) return json({ error: 'forbidden' }, 403)

    if (body.action === 'invite' || body.action === 'reset') {
      if (!target.email) return json({ error: 'ผู้ใช้ยังไม่มีอีเมล' }, 400)
      const appUrl = appUrlOf(body.redirect_to)
      if (!appUrl) return json({ error: 'redirect_to ไม่ถูกต้อง' }, 400)
      const isInvite = body.action === 'invite'
      if (isInvite && target.auth_user_id) return json({ error: 'บัญชีนี้เปิดใช้งานแล้ว ใช้ "ส่งลิงก์รีเซ็ตรหัสผ่าน" แทน' }, 409)
      if (!isInvite && !target.auth_user_id) return json({ error: 'ผู้ใช้ยังไม่มีบัญชี ใช้ "ส่งคำเชิญเปิดบัญชี" แทน' }, 409)
      if (isInvite) await admin.auth.admin.createUser({ email: target.email, email_confirm: true }) // ok if it already exists
      const { data: link, error: le } = await admin.auth.admin.generateLink({ type: 'recovery', email: target.email, options: { redirectTo: appUrl } })
      if (le || !link?.properties?.action_link) return json({ error: le?.message ?? 'สร้างลิงก์ไม่สำเร็จ' }, 400)
      if (isInvite) await admin.from('profiles').update({ auth_user_id: link.user.id }).eq('id', target.id)
      const s = await getSmtp()
      const m = layout(isInvite
        ? { name: target.full_name, lead: 'ทางโรงแรมได้เปิดบัญชีใช้งานระบบ <b>ABR.Kene</b> ให้คุณเรียบร้อยแล้ว กรุณากดปุ่มด้านล่างเพื่อตั้งรหัสผ่านและเข้าสู่ระบบเป็นครั้งแรก', button: 'ตั้งรหัสผ่านและเข้าสู่ระบบ', url: link.properties.action_link, account: target.email, note: 'ลิงก์มีอายุจำกัด หากหมดอายุกรุณาแจ้ง HR หรือ IT เพื่อส่งใหม่', appUrl, contact: s?.from_email ?? '' }
        : { name: target.full_name, lead: 'เราได้รับคำขอตั้งรหัสผ่านใหม่สำหรับบัญชี <b>ABR.Kene</b> ของคุณ กรุณากดปุ่มด้านล่างเพื่อกำหนดรหัสผ่านใหม่', button: 'ตั้งรหัสผ่านใหม่', url: link.properties.action_link, note: 'ลิงก์มีอายุจำกัดและใช้ได้ครั้งเดียว', appUrl, contact: s?.from_email ?? '' })
      try { await send(target.email, isInvite ? 'เชิญเข้าใช้งานระบบ ABR.Kene — Away Bangkok Riverside Kene' : 'ตั้งรหัสผ่านใหม่ — ABR.Kene', m) } catch (e) { return json({ error: (e as Error).message }, 400) }
      return json({ ok: true })
    }

    if (body.action === 'set_active') {
      if (target.id === me.id) return json({ error: 'ปิดบัญชีตัวเองไม่ได้' }, 400)
      const active = !!body.active
      await admin.from('profiles').update({ is_active: active, deactivated_at: active ? null : new Date().toISOString() }).eq('id', target.id)
      if (target.auth_user_id) await admin.auth.admin.updateUserById(target.auth_user_id, { ban_duration: active ? 'none' : '876000h' })
      return json({ ok: true })
    }
    return json({ error: 'unknown action' }, 400)
  } catch (e) {
    return json({ error: String(e) }, 500)
  }
})
