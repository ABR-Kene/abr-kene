import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Building2, KeyRound } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

export const MIN_PASSWORD = 8

/** Landing page of the password-reset email link: choose a new password. */
export default function ResetPassword() {
  const { recovering, ready, setRecovering } = useAuth()
  const navigate = useNavigate()
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    if (pw.length < MIN_PASSWORD) return setError(`รหัสผ่านต้องยาวอย่างน้อย ${MIN_PASSWORD} ตัวอักษร`)
    if (pw !== pw2) return setError('รหัสผ่านทั้งสองช่องไม่ตรงกัน')
    setBusy(true)
    const { error: err } = await supabase.auth.updateUser({ password: pw })
    setBusy(false)
    if (err) return setError(err.message.toLowerCase().includes('different') ? 'รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม' : `เปลี่ยนรหัสผ่านไม่สำเร็จ: ${err.message}`)
    toast.success('ตั้งรหัสผ่านใหม่เรียบร้อยแล้ว')
    setRecovering(false)
    navigate('/dashboard', { replace: true })
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm space-y-5 rounded-2xl border bg-card p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground"><Building2 className="size-5" /></span>
          <div>
            <h1 className="text-lg">ตั้งรหัสผ่านใหม่</h1>
            <p className="text-sm text-muted-foreground">ABR.Kene</p>
          </div>
        </div>
        {!ready ? (
          <p className="text-sm text-muted-foreground">กำลังตรวจสอบลิงก์…</p>
        ) : !recovering ? (
          <div className="space-y-3 text-sm">
            <p className="rounded-md bg-amber-50 p-3 text-amber-800">ลิงก์นี้ไม่ถูกต้อง หมดอายุ หรือถูกใช้ไปแล้ว กรุณาขอลิงก์ใหม่จากหน้าเข้าสู่ระบบ</p>
            <Link to="/login" className="text-primary hover:underline">← ไปหน้าเข้าสู่ระบบ</Link>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="np">รหัสผ่านใหม่</Label>
              <Input id="np" type="password" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} />
              <p className="text-xs text-muted-foreground">อย่างน้อย {MIN_PASSWORD} ตัวอักษร</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="np2">ยืนยันรหัสผ่านใหม่</Label>
              <Input id="np2" type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} />
            </div>
            {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
            <Button type="submit" variant="accent" className="w-full font-heading" disabled={busy}>
              <KeyRound /> {busy ? 'กำลังบันทึก...' : 'บันทึกรหัสผ่านใหม่'}
            </Button>
          </form>
        )}
      </div>
    </div>
  )
}
