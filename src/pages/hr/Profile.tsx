import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Camera, KeyRound, Save } from 'lucide-react'

import Avatar from '@/components/Avatar'
import PageHeader from '@/components/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useAuth } from '@/context/AuthContext'
import { canManageProfiles } from '@/lib/access'
import { POSITION_SUGGESTIONS } from '@/data/positions'
import { uploadImageWithThumbnail } from '@/lib/images'
import { authRedirectUrl, supabase } from '@/lib/supabase'
import { DEPARTMENTS, ROLES } from '@/types'

interface Form {
  username: string
  first_name_th: string
  last_name_th: string
  nickname_th: string
  first_name_en: string
  last_name_en: string
  nickname_en: string
  position: string
  email: string
  personal_email: string
  phone_ext: string
  ta_code: string
}

const EMPTY: Form = {
  username: '',
  first_name_th: '',
  last_name_th: '',
  nickname_th: '',
  first_name_en: '',
  last_name_en: '',
  nickname_en: '',
  position: '',
  email: '',
  personal_email: '',
  phone_ext: '',
  ta_code: '',
}

const USERNAME_RE = /^[a-z0-9._-]{3,30}$/
const EN_RE = /^[A-Za-z][A-Za-z .'-]*$/
const TH_RE = /^[ก-๙][ก-๙ .'-]*$/

export default function Profile() {
  const { user, updateUser } = useAuth()
  const [form, setForm] = useState<Form>(EMPTY)
  const [paths, setPaths] = useState<{ full: string | null; thumb: string | null }>({ full: null, thumb: null })
  const [targetId, setTargetId] = useState<string | null>(null)
  const [people, setPeople] = useState<{ id: string; full_name: string; department: string }[]>([])
  const [fullName0, setFullName] = useState('')
  const [dept, setDept] = useState('')
  const [roleLevel, setRoleLevel] = useState('5')
  const [managerId, setManagerId] = useState('')
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const manager = !!user && canManageProfiles(user)
  const profileId = targetId ?? user?.id ?? ''
  const isSelf = !!user && profileId === user.id

  useEffect(() => {
    if (!manager) return
    supabase
      .from('profiles')
      .select('id, full_name, department')
      .order('department')
      .order('full_name')
      .then(({ data }) => setPeople((data as typeof people) ?? []))
  }, [manager])

  const load = useCallback(async () => {
    if (!profileId) return
    const { data } = await supabase.from('profiles').select('*').eq('id', profileId).maybeSingle()
    if (!data) return
    const d = data as Record<string, string | null>
    setDept(d.department ?? '')
    setRoleLevel(String(d.role_level ?? '5'))
    setFullName(d.full_name ?? '')
    setManagerId(d.manager_id ?? '')
    setForm({
      username: d.username ?? '',
      first_name_th: d.first_name_th ?? '',
      last_name_th: d.last_name_th ?? '',
      nickname_th: d.nickname_th ?? '',
      first_name_en: d.first_name_en ?? '',
      last_name_en: d.last_name_en ?? '',
      nickname_en: d.nickname_en ?? '',
      position: d.position ?? '',
      email: d.email ?? '',
      personal_email: d.personal_email ?? '',
      phone_ext: d.phone_ext ?? '',
      ta_code: d.ta_code ?? '',
    })
    setPaths({ full: d.avatar_path ?? null, thumb: d.avatar_thumb_path ?? null })
  }, [profileId])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  if (!user) return null
  // HR cannot promote themselves or touch Admin/Executive accounts; only Admin can.
  const lockedRole = user.role !== 1 && (isSelf || Number(roleLevel) <= 2)
  const shownDept = isSelf ? user.department : dept
  const role = ROLES.find((r) => r.level === (isSelf ? user.role : Number(roleLevel)))
  const shownName = isSelf ? user.name : fullName0
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function onPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !user || !profileId) return
    if (!file.type.startsWith('image/')) return void toast.error('เลือกไฟล์รูปภาพเท่านั้น')
    if (file.size > 10 * 1024 * 1024) return void toast.error('ไฟล์ใหญ่เกิน 10 MB')
    setUploading(true)
    try {
      const up = await uploadImageWithThumbnail(file, `avatars/${profileId}`)
      const { error } = await supabase
        .from('profiles')
        .update({ avatar_path: up.file_path, avatar_thumb_path: up.thumbnail_path })
        .eq('id', profileId)
      if (error) throw error
      // Drop the previous photo so the 1 GB image quota is not wasted.
      const old = [paths.full, paths.thumb].filter(Boolean) as string[]
      if (old.length) void supabase.storage.from('images').remove(old)
      setPaths({ full: up.file_path, thumb: up.thumbnail_path })
      if (isSelf) updateUser({ avatarThumb: up.thumbnail_path })
      toast.success('เปลี่ยนรูปโปรไฟล์แล้ว')
    } catch (err) {
      toast.error('อัปโหลดรูปไม่สำเร็จ', { description: err instanceof Error ? err.message : String(err) })
    }
    setUploading(false)
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!user) return
    const f = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v.trim()])) as Form
    const username = f.username.toLowerCase()
    if (username && !USERNAME_RE.test(username))
      return void toast.error('ชื่อผู้ใช้ไม่ถูกต้อง', { description: 'ใช้ภาษาอังกฤษตัวพิมพ์เล็ก ตัวเลข . _ - ความยาว 3–30 ตัวอักษร' })
    for (const k of ['first_name_th', 'last_name_th', 'nickname_th'] as const)
      if (f[k] && !TH_RE.test(f[k])) return void toast.error('ชื่อภาษาไทยต้องเป็นตัวอักษรไทยเท่านั้น')
    for (const k of ['first_name_en', 'last_name_en', 'nickname_en'] as const)
      if (f[k] && !EN_RE.test(f[k])) return void toast.error('ชื่อภาษาอังกฤษต้องเป็นตัวอักษร A–Z เท่านั้น')
    if (!f.first_name_th) return void toast.error('กรุณากรอกชื่อ (ไทย)')
    const email = f.email.toLowerCase()
    const personalEmail = f.personal_email.toLowerCase()
    if (personalEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(personalEmail)) return void toast.error('รูปแบบอีเมลส่วนตัวไม่ถูกต้อง')
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return void toast.error('รูปแบบอีเมลไม่ถูกต้อง')

    const fullName = `${f.first_name_th} ${f.last_name_th}`.trim()
    setSaving(true)
    const adminFields = manager && !lockedRole ? { department: dept, role_level: Number(roleLevel) } : {}
    const { error } = await supabase
      .from('profiles')
      .update({
        username: username || null,
        full_name: fullName,
        first_name_th: f.first_name_th || null,
        last_name_th: f.last_name_th || null,
        nickname_th: f.nickname_th || null,
        first_name_en: f.first_name_en || null,
        last_name_en: f.last_name_en || null,
        nickname_en: f.nickname_en || null,
        position: f.position || null,
        personal_email: personalEmail || null,
        phone_ext: f.phone_ext || null,
        ...(manager ? { manager_id: managerId || null } : {}),
        ...(manager ? { email: email || null, ta_code: f.ta_code || null } : {}),
        ...adminFields,
      })
      .eq('id', profileId)
    setSaving(false)
    if (error) {
      return void toast.error(
        error.code === '23505' ? 'ชื่อผู้ใช้หรืออีเมลนี้มีคนใช้แล้ว' : 'บันทึกไม่สำเร็จ',
        { description: error.code === '23505' ? 'ลองใช้ชื่ออื่น' : error.message },
      )
    }
    setForm({ ...f, username, email, personal_email: personalEmail })
    setFullName(fullName)
    if (isSelf) updateUser({ name: fullName, position: f.position || null, ...(manager && !lockedRole ? { department: dept as typeof user.department, role: Number(roleLevel) as typeof user.role } : {}) })
    toast.success('บันทึกโปรไฟล์แล้ว')
  }

  const positions = POSITION_SUGGESTIONS[shownDept] ?? []

  return (
    <div>
      <PageHeader title="โปรไฟล์ของฉัน" description="ข้อมูลส่วนตัวที่แสดงในระบบ" />
      {manager && (
        <Card className="mb-4 py-3">
          <CardContent className="flex flex-wrap items-center gap-3">
            <Label className="shrink-0">แก้ไขโปรไฟล์ของ</Label>
            <Select value={targetId ?? user.id} onValueChange={(v) => setTargetId(v === user.id ? null : v)}>
              <SelectTrigger className="w-full sm:w-80">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={user.id}>ตัวฉันเอง</SelectItem>
                {people
                  .filter((p) => p.id !== user.id)
                  .map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.full_name} · {p.department}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            <span className="text-xs text-muted-foreground">Admin / HR แก้ไขข้อมูล แผนก และระดับสิทธิ์ของพนักงานได้</span>
          </CardContent>
        </Card>
      )}
      <form onSubmit={save} className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardContent className="flex flex-col items-center gap-3 text-center">
            <Avatar name={shownName} path={paths.thumb} className="size-28 text-4xl" />
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPhoto} />
            <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => fileRef.current?.click()}>
              <Camera /> {uploading ? 'กำลังอัปโหลด...' : 'เปลี่ยนรูป'}
            </Button>
            <div>
              <p className="font-heading text-lg font-semibold text-primary">{shownName}</p>
              {form.username && <p className="text-sm text-muted-foreground">@{form.username}</p>}
              <p className="mt-1 text-sm">{form.position || 'ยังไม่ระบุตำแหน่ง'}</p>
              <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                <Badge variant="secondary">{shownDept}</Badge>
                <Badge variant="outline">{role?.label}</Badge>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">ข้อมูลโปรไฟล์</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2 sm:col-span-3">
              <Label htmlFor="p-username">ชื่อผู้ใช้ (ภาษาอังกฤษ)</Label>
              <Input
                id="p-username"
                value={form.username}
                onChange={(e) => setForm((f) => ({ ...f, username: e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, '') }))}
                placeholder="เช่น somchai.j"
                maxLength={30}
                autoCapitalize="none"
                autoComplete="off"
              />
              <p className="text-xs text-muted-foreground">ตัวพิมพ์เล็ก ตัวเลข . _ - เท่านั้น 3–30 ตัวอักษร และต้องไม่ซ้ำกับคนอื่น</p>
            </div>

            <div className="space-y-2 sm:col-span-3">
              <Label htmlFor="p-email">อีเมล (ใช้เข้าสู่ระบบและรับลิงก์รีเซ็ตรหัสผ่าน)</Label>
              <Input
                id="p-email"
                type="email"
                value={form.email}
                onChange={set('email')}
                disabled={!manager}
                placeholder="name@company.com"
                autoCapitalize="none"
                autoComplete="off"
              />
              {!manager && <p className="text-xs text-muted-foreground">เปลี่ยนอีเมลได้โดย HR / Admin</p>}
            </div>

            <div className="space-y-2 sm:col-span-3">
              <Label htmlFor="p-pemail">อีเมลส่วนตัว (ไม่บังคับ)</Label>
              <Input id="p-pemail" type="email" value={form.personal_email} onChange={set('personal_email')} placeholder="name@gmail.com" autoCapitalize="none" autoComplete="off" />
              <p className="text-xs text-muted-foreground">ตำแหน่งที่ไม่มีอีเมลบริษัท ใช้อีเมลส่วนตัวเป็นอีเมลเข้าสู่ระบบได้ (ใส่ในช่องอีเมลด้านบน) · อีเมลส่วนตัวจะแสดงในผังองค์กรเฉพาะผู้จัดการขึ้นไปและเจ้าของโปรไฟล์</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="p-ext">เบอร์ภายใน (Ext.)</Label>
              <Input id="p-ext" value={form.phone_ext} onChange={set('phone_ext')} placeholder="เช่น 2134" autoComplete="off" />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="p-mgr">หัวหน้างานโดยตรง (Reports To)</Label>
              <select
                id="p-mgr"
                value={managerId}
                onChange={(e) => setManagerId(e.target.value)}
                disabled={!manager}
                className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm disabled:opacity-60"
              >
                <option value="">— ไม่ระบุ (ใช้หัวหน้าแผนกอัตโนมัติ) —</option>
                {people.filter((p) => p.id !== profileId).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name} · {p.department}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2 sm:col-span-3">
              <Label htmlFor="p-ta">รหัสพนักงาน (Time Attendance)</Label>
              <Input id="p-ta" value={form.ta_code} onChange={set('ta_code')} disabled={!manager} placeholder="เช่น 00123" autoComplete="off" />
              <p className="text-xs text-muted-foreground">ใช้เชื่อมข้อมูลลงเวลาจากเครื่องสแกน (n8n) {!manager && '— แก้ไขได้โดย HR / Admin'}</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="p-fth">ชื่อ (ไทย)</Label>
              <Input id="p-fth" value={form.first_name_th} onChange={set('first_name_th')} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="p-lth">นามสกุล (ไทย)</Label>
              <Input id="p-lth" value={form.last_name_th} onChange={set('last_name_th')} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="p-nth">ชื่อเล่น (ไทย)</Label>
              <Input id="p-nth" value={form.nickname_th} onChange={set('nickname_th')} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="p-fen">First name (English)</Label>
              <Input id="p-fen" value={form.first_name_en} onChange={set('first_name_en')} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="p-len">Last name (English)</Label>
              <Input id="p-len" value={form.last_name_en} onChange={set('last_name_en')} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="p-nen">Nickname (English)</Label>
              <Input id="p-nen" value={form.nickname_en} onChange={set('nickname_en')} />
            </div>

            <div className="space-y-2 sm:col-span-3">
              <Label htmlFor="p-pos">ตำแหน่ง / หน้าที่ในแผนก {shownDept}</Label>
              <Input id="p-pos" list="position-list" value={form.position} onChange={set('position')} placeholder="เลือกหรือพิมพ์ตำแหน่ง" />
              <datalist id="position-list">
                {positions.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            </div>

            <div className="grid gap-4 sm:col-span-3 sm:grid-cols-2">
              <div className="space-y-2">
                <Label>แผนก</Label>
                {manager && !lockedRole ? (
                  <Select value={dept} onValueChange={setDept}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {DEPARTMENTS.map((d) => (
                        <SelectItem key={d} value={d}>
                          {d}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input value={shownDept} disabled />
                )}
              </div>
              <div className="space-y-2">
                <Label>ระดับสิทธิ์</Label>
                {manager && !lockedRole ? (
                  <Select value={roleLevel} onValueChange={setRoleLevel}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ROLES.filter((r) => user.role === 1 || r.level >= 3).map((r) => (
                        <SelectItem key={r.level} value={String(r.level)}>
                          {r.level}. {r.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input value={role?.label ?? ''} disabled />
                )}
              </div>
              {(!manager || lockedRole) && (
                <p className="text-xs text-muted-foreground sm:col-span-2">
                  {manager ? 'แผนกและระดับสิทธิ์ของตัวเองหรือของ Admin/Executive แก้ได้โดย Admin เท่านั้น' : 'แผนกและระดับสิทธิ์แก้ไขได้โดย Admin / HR เท่านั้น'}
                </p>
              )}
            </div>

            <div className="flex justify-end sm:col-span-3">
              <Button type="submit" variant="accent" disabled={saving}>
                <Save /> {saving ? 'กำลังบันทึก...' : 'บันทึกโปรไฟล์'}
              </Button>
            </div>
          </CardContent>
        </Card>
      </form>

      {isSelf && <PasswordCard email={user.email ?? form.email} />}
    </div>
  )
}

/** Self-service password change: sends a reset link to the signed-in employee's own email. */
function PasswordCard({ email }: { email: string }) {
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)

  async function send() {
    if (!email) return void toast.error('ยังไม่มีอีเมลในโปรไฟล์', { description: 'ติดต่อ HR / Admin เพื่อเพิ่มอีเมล' })
    setBusy(true)
    const { error } = await supabase.auth.resetPasswordForEmail(email.toLowerCase(), { redirectTo: authRedirectUrl() })
    setBusy(false)
    if (error) return void toast.error(error.status === 429 ? 'ส่งอีเมลถี่เกินไป กรุณารอสักครู่' : 'ส่งลิงก์ไม่สำเร็จ', { description: error.message })
    setSent(true)
    toast.success('ส่งลิงก์เปลี่ยนรหัสผ่านไปที่อีเมลแล้ว')
  }

  return (
    <Card className="mt-4">
      <CardHeader>
        <CardTitle className="text-base">รหัสผ่าน</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              กดปุ่มด้านล่างเพื่อรับลิงก์ตั้งรหัสผ่านใหม่ทางอีเมล <b className="text-foreground">{email || '(ยังไม่มีอีเมล)'}</b> ลิงก์ใช้ได้ครั้งเดียวและมีอายุจำกัด
            </p>
            <Button type="button" variant="outline" disabled={busy || sent} onClick={send}>
              <KeyRound /> {sent ? 'ส่งลิงก์แล้ว ตรวจสอบอีเมลของคุณ' : busy ? 'กำลังส่ง...' : 'ส่งลิงก์เปลี่ยนรหัสผ่านทางอีเมล'}
            </Button>
          
      </CardContent>
    </Card>
  )
}
