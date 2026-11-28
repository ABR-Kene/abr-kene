import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Building2, KeyRound, LogIn, MailCheck } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'

export default function Login() {
  const { user, ready, authError } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [mode, setMode] = useState<'signin' | 'forgot'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [sent, setSent] = useState(false)

  if (user) return <Navigate to="/dashboard" replace />
  if (!ready) return <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">กำลังตรวจสอบการเข้าสู่ระบบ…</div>

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const id = email.trim().toLowerCase()
    let err: { message: string } | null = null
    if (id.includes('@')) {
      err = (await supabase.auth.signInWithPassword({ email: id, password })).error
    } else {
      // Username: resolved to the account on the server, the email is never returned to the browser.
      const { data, error: fe } = await supabase.functions.invoke('signin', { body: { username: id, password } })
      if (fe || !data?.access_token) err = { message: 'invalid' }
      else err = (await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token })).error
    }
    setBusy(false)
    if (err) setError(err.message.toLowerCase().includes('invalid') ? 'ชื่อผู้ใช้/อีเมล หรือรหัสผ่านไม่ถูกต้อง' : `เข้าสู่ระบบไม่สำเร็จ: ${err.message}`)
    // On success AuthContext loads the profile and this page redirects.
  }

  async function handleForgot(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const { data: r, error: fe } = await supabase.functions.invoke('auth-mail', { body: { action: 'forgot', identifier: email.trim().toLowerCase() } })
    setBusy(false)
    if (fe || r?.error) return setError('ระบบส่งอีเมลยังไม่พร้อมใช้งาน กรุณาติดต่อ IT / HR เพื่อขอรีเซ็ตรหัสผ่าน')
    setSent(true)
  }

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      {/* Brand panel */}
      <div className="relative flex flex-col justify-between overflow-hidden bg-primary px-6 py-10 text-primary-foreground lg:w-1/2 lg:px-14 lg:py-16">
        <div className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-secondary/20" />
        <div className="pointer-events-none absolute -bottom-32 -left-16 size-80 rounded-full bg-accent/15" />
        <div className="relative flex items-center gap-3">
          <span className="flex size-11 items-center justify-center rounded-xl bg-accent text-accent-foreground">
            <Building2 className="size-6" />
          </span>
          <span className="font-heading text-lg font-semibold">ABR.Kene</span>
        </div>
        <div className="relative mt-10 lg:mt-0">
          <h1 className="font-heading text-3xl leading-tight font-semibold !text-white lg:text-5xl">
            ระบบบริหารงานบุคคล
            <br />
            และปฏิบัติการโรงแรม
          </h1>
          <p className="mt-4 max-w-md text-secondary">
            Back of House ครบในที่เดียว: งานบุคคล แจ้งซ่อม ห้องพัก ส่งมอบกะ และประกาศภายใน
          </p>
        </div>
        <p className="relative mt-10 hidden text-sm text-secondary/80 lg:block">
          ABR.Kene · Away Bangkok Riverside Kene
        </p>
      </div>

      {/* Form panel */}
      <div className="flex flex-1 items-center justify-center px-4 py-10">
        {mode === 'signin' && (
          <form onSubmit={handleSignIn} className="w-full max-w-sm space-y-5 rounded-2xl border bg-card p-6 shadow-sm">
            <div>
              <h2 className="text-xl">เข้าสู่ระบบพนักงาน</h2>
              <p className="mt-1 text-sm text-muted-foreground">ใช้อีเมลและรหัสผ่านของคุณ</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="email">ชื่อผู้ใช้ หรือ อีเมล</Label>
              <Input id="email" type="text" autoCapitalize="none" autoCorrect="off" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">รหัสผ่าน</Label>
                <button type="button" className="text-xs text-primary hover:underline" onClick={() => { setMode('forgot'); setError(''); setSent(false) }}>
                  ลืมรหัสผ่าน?
                </button>
              </div>
              <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            {(error || authError) && (
              <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error || authError}</p>
            )}
            <Button type="submit" variant="accent" size="lg" className="w-full font-heading" disabled={busy}>
              <LogIn /> {busy ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}
            </Button>
          </form>
        )}

        {mode === 'forgot' && (
          <form onSubmit={handleForgot} className="w-full max-w-sm space-y-5 rounded-2xl border bg-card p-6 shadow-sm">
            <div>
              <h2 className="text-xl">ลืมรหัสผ่าน</h2>
              <p className="mt-1 text-sm text-muted-foreground">กรอกอีเมลที่ใช้เข้าระบบ เราจะส่งลิงก์สำหรับตั้งรหัสผ่านใหม่ให้</p>
            </div>
            {sent ? (
              <div className="space-y-2 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">
                <p className="flex items-center gap-2 font-medium"><MailCheck className="size-4" /> ส่งคำขอแล้ว</p>
                <p>หากอีเมลนี้มีอยู่ในระบบ จะได้รับลิงก์ภายในไม่กี่นาที (ตรวจสอบกล่องจดหมายขยะด้วย) ลิงก์ใช้ได้ครั้งเดียวและมีอายุจำกัด</p>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  <Label htmlFor="fe">อีเมล</Label>
                  <Input id="fe" type="text" autoCapitalize="none" autoCorrect="off" required value={email} onChange={(e) => setEmail(e.target.value)} />
                </div>
                {error && <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
                <Button type="submit" variant="accent" size="lg" className="w-full font-heading" disabled={busy}>
                  <KeyRound /> {busy ? 'กำลังส่ง...' : 'ส่งลิงก์ตั้งรหัสผ่านใหม่'}
                </Button>
              </>
            )}
            <button type="button" className="w-full text-center text-sm text-primary hover:underline" onClick={() => { setMode('signin'); setError('') }}>
              ← กลับไปหน้าเข้าสู่ระบบ
            </button>
          </form>
        )}

      </div>
    </div>
  )
}
