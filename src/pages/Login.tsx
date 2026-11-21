import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Building2, LogIn } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAuth } from '@/context/AuthContext'
import { supabase } from '@/lib/supabase'
import { DEPARTMENTS, ROLES } from '@/types'
import type { Department, RoleLevel } from '@/types'

export default function Login() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const [name, setName] = useState('สมชาย ใจดี')
  const [role, setRole] = useState<string>('5')
  const [department, setDepartment] = useState<string>('Front Office')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (user) return <Navigate to="/dashboard" replace />

  const selectedRole = ROLES.find((r) => String(r.level) === role)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    const fullName = name.trim() || 'ผู้ใช้ทดสอบ'
    const roleLevel = Number(role) as RoleLevel

    // Mock login: find-or-create a profile row so every action is tied to a real id.
    // An existing profile keeps whatever the user saved on their profile page.
    const code = `mock-${department}-${roleLevel}-${fullName}`.toLowerCase().replace(/\s+/g, '-')
    const existing = await supabase
      .from('profiles')
      .select('id, full_name, avatar_thumb_path, position')
      .eq('employee_code', code)
      .maybeSingle()
    let data: { id: string; full_name?: string; avatar_thumb_path?: string | null; position?: string | null } | null =
      (existing.data as typeof data) ?? null
    let dbError = existing.error
    if (!data && !dbError) {
      const ins = await supabase
        .from('profiles')
        .insert({ employee_code: code, full_name: fullName, role_level: roleLevel, department })
        .select('id')
        .single()
      data = ins.data as typeof data
      dbError = ins.error
    }
    setBusy(false)

    if (dbError || !data) {
      setError(`เชื่อมต่อฐานข้อมูลไม่ได้: ${dbError?.message ?? 'ไม่ทราบสาเหตุ'}`)
      return
    }
    login({
      id: data.id,
      name: data.full_name || fullName,
      role: roleLevel,
      department: department as Department,
      avatarThumb: data.avatar_thumb_path ?? null,
      position: data.position ?? null,
    })
    navigate('/dashboard', { replace: true })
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
          เวอร์ชันทดสอบ (Mock Login)
        </p>
      </div>

      {/* Form panel */}
      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <form
          onSubmit={handleSubmit}
          className="w-full max-w-sm space-y-5 rounded-2xl border bg-card p-6 shadow-sm"
        >
          <div>
            <h2 className="text-xl">เข้าสู่ระบบ</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              เลือกสิทธิ์และแผนกเพื่อจำลองการใช้งาน
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="name">ชื่อผู้ใช้</Label>
            <Input id="name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>

          <div className="space-y-2">
            <Label>ระดับสิทธิ์ (Role)</Label>
            <Select value={role} onValueChange={setRole}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.map((r) => (
                  <SelectItem key={r.level} value={String(r.level)}>
                    {r.level}. {r.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {selectedRole && (
              <p className="text-xs text-muted-foreground">{selectedRole.description}</p>
            )}
          </div>

          <div className="space-y-2">
            <Label>แผนก</Label>
            <Select value={department} onValueChange={setDepartment}>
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
          </div>

          {error && (
            <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}

          <Button type="submit" variant="accent" size="lg" className="w-full font-heading" disabled={busy}>
            <LogIn /> {busy ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}
          </Button>
        </form>
      </div>
    </div>
  )
}
