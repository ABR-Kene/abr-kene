import { useEffect, useState } from 'react'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { authRedirectUrl, supabase } from '@/lib/supabase'

interface S { host: string; port: number; secure: boolean; username: string; from_email: string; from_name: string; reply_to: string | null }

async function call(body: Record<string, unknown>) {
  const { data, error } = await supabase.functions.invoke('admin-users', { body })
  if (error) {
    let msg = error.message
    try {
      const j = await (error as { context?: Response }).context?.json()
      if (j?.error) msg = j.error
    } catch { /* keep */ }
    throw new Error(msg)
  }
  return data
}

/** Admin-only: outgoing mail (Google Workspace SMTP). The password is write-only and stored server-side only. */
export default function SmtpSettings() {
  const [s, setS] = useState<S | null>(null)
  const [hasPw, setHasPw] = useState(false)
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    call({ action: 'get_smtp' })
      .then((d) => { setS(d.settings); setHasPw(d.has_password) })
      .catch((e) => toast.error('โหลดการตั้งค่าอีเมลไม่สำเร็จ', { description: e.message }))
  }, [])

  if (!s) return <p className="py-8 text-center text-sm text-muted-foreground">กำลังโหลด…</p>
  const set = <K extends keyof S>(k: K, v: S[K]) => setS({ ...s, [k]: v })

  async function save() {
    setBusy(true)
    try {
      await call({ action: 'save_smtp', settings: { ...s, password: pw } })
      if (pw) setHasPw(true)
      setPw('')
      toast.success('บันทึกการตั้งค่าอีเมลแล้ว')
    } catch (e) {
      toast.error('บันทึกไม่สำเร็จ', { description: (e as Error).message })
    }
    setBusy(false)
  }

  async function test() {
    setBusy(true)
    try {
      const d = await call({ action: 'test_smtp', redirect_to: authRedirectUrl() })
      toast.success(`ส่งอีเมลทดสอบไปที่ ${d.to} แล้ว`)
    } catch (e) {
      toast.error('ส่งทดสอบไม่สำเร็จ', { description: (e as Error).message })
    }
    setBusy(false)
  }

  const field = (label: string, node: React.ReactNode) => (
    <label className="block"><span className="mb-1 block text-sm font-medium">{label}</span>{node}</label>
  )

  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div>
          <h2 className="text-lg">ตั้งค่าอีเมลขาออก (SMTP)</h2>
          <p className="text-sm text-muted-foreground">ใช้ส่งอีเมลเชิญเปิดบัญชีและตั้งรหัสผ่านใหม่ให้พนักงาน (Google Workspace: ใช้ App Password ของบัญชีผู้ส่ง ไม่ใช่รหัสผ่านปกติ)</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {field('SMTP Host', <Input className="h-11" value={s.host} onChange={(e) => set('host', e.target.value)} />)}
          {field('Port', <Input className="h-11" type="number" value={s.port} onChange={(e) => set('port', Number(e.target.value))} />)}
          {field('ชื่อผู้ใช้ SMTP (อีเมลผู้ส่ง)', <Input className="h-11" value={s.username} onChange={(e) => set('username', e.target.value)} />)}
          {field('รหัสผ่าน / App Password', <Input className="h-11" type="password" autoComplete="new-password" placeholder={hasPw ? '•••••••• (ตั้งไว้แล้ว เว้นว่างไว้ถ้าไม่เปลี่ยน)' : 'ยังไม่ได้ตั้ง'} value={pw} onChange={(e) => setPw(e.target.value)} />)}
          {field('ส่งจากอีเมล (From)', <Input className="h-11" value={s.from_email} onChange={(e) => set('from_email', e.target.value)} />)}
          {field('ชื่อผู้ส่งที่แสดง', <Input className="h-11" value={s.from_name} onChange={(e) => set('from_name', e.target.value)} />)}
          {field('Reply-To (ถ้ามี)', <Input className="h-11" value={s.reply_to ?? ''} onChange={(e) => set('reply_to', e.target.value)} />)}
          {field('การเข้ารหัส', (
            <select className="h-11 w-full rounded-md border border-input bg-card px-3 text-sm" value={s.secure ? 'ssl' : 'starttls'} onChange={(e) => set('secure', e.target.value === 'ssl')}>
              <option value="ssl">SSL/TLS (Port 465 แนะนำ)</option>
              <option value="starttls">STARTTLS (Port 587)</option>
            </select>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">รหัสผ่านถูกเก็บฝั่งเซิร์ฟเวอร์เท่านั้น ไม่ส่งกลับมาแสดงในหน้านี้ · ต้องบันทึกก่อนจึงกดส่งทดสอบได้ (ระบบส่งอีเมลทดสอบถึงอีเมลของคุณเอง)</p>
        <div className="flex flex-wrap gap-2">
          <Button className="h-11" disabled={busy} onClick={save}>บันทึกการตั้งค่า</Button>
          <Button variant="outline" className="h-11" disabled={busy || !hasPw} onClick={test}>ส่งอีเมลทดสอบถึงฉัน</Button>
        </div>
      </CardContent>
    </Card>
  )
}
