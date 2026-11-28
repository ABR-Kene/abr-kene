import { useCallback, useEffect, useMemo, useState } from 'react'
import { KeyRound, MailPlus, Pencil, Plus, Power, Search } from 'lucide-react'
import { toast } from 'sonner'

import Avatar from '@/components/Avatar'
import Modal from '@/components/Modal'
import PageHeader from '@/components/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/context/AuthContext'
import SmtpSettings from '@/pages/admin/SmtpSettings'
import { authRedirectUrl, supabase } from '@/lib/supabase'
import { DEPARTMENTS, ROLES } from '@/types'
import { accountState, assignableRoles, canEditTarget, canEditUsers, suggestUsername, validateDraft } from '@/utils/userAdmin'
import type { AccountState } from '@/utils/userAdmin'

interface Row {
  id: string
  auth_user_id: string | null
  employee_code: string | null
  username: string | null
  full_name: string
  first_name_th: string | null
  last_name_th: string | null
  nickname_th: string | null
  first_name_en: string | null
  last_name_en: string | null
  email: string | null
  personal_email: string | null
  phone_ext: string | null
  ta_code: string | null
  department: string
  position: string | null
  role_level: number
  manager_id: string | null
  start_date: string | null
  can_issue_tax_invoice: boolean
  allow_ot_bank: boolean
  is_active: boolean
  avatar_thumb_path: string | null
}

const COLS =
  'id, auth_user_id, employee_code, username, full_name, first_name_th, last_name_th, nickname_th, first_name_en, last_name_en, email, personal_email, phone_ext, ta_code, department, position, role_level, manager_id, start_date, can_issue_tax_invoice, allow_ot_bank, is_active, avatar_thumb_path'

const ROLE_SHORT: Record<number, string> = { 1: 'Admin/Dev', 2: 'Executive', 3: 'Manager', 4: 'Supervisor', 5: 'Operation' }
const ROLE_CLS: Record<number, string> = {
  1: 'bg-primary text-primary-foreground',
  2: 'bg-accent/30 text-foreground',
  3: 'bg-secondary text-foreground',
  4: 'bg-success/15 text-success',
  5: 'bg-muted text-muted-foreground',
}
const STATE_LABEL: Record<AccountState, { text: string; cls: string }> = {
  active: { text: 'ใช้งาน', cls: 'text-success' },
  pending: { text: 'รอเปิดบัญชี', cls: 'text-warning-foreground' },
  invited: { text: 'ส่งคำเชิญแล้ว', cls: 'text-warning-foreground' },
  inactive: { text: 'ปิดใช้งาน', cls: 'text-muted-foreground' },
}

const sel = 'h-11 w-full rounded-md border border-input bg-card px-3 text-sm'

const EMPTY = {
  first_name_th: '', last_name_th: '', nickname_th: '', first_name_en: '', last_name_en: '',
  email: '', personal_email: '', phone_ext: '', username: '', employee_code: '', ta_code: '',
  department: 'Front Office', position: '', role_level: 5, manager_id: '', start_date: '',
  can_issue_tax_invoice: false, allow_ot_bank: false,
}
type Form = typeof EMPTY

const toForm = (r: Row): Form => ({
  first_name_th: r.first_name_th ?? '', last_name_th: r.last_name_th ?? '', nickname_th: r.nickname_th ?? '',
  first_name_en: r.first_name_en ?? '', last_name_en: r.last_name_en ?? '',
  email: r.email ?? '', personal_email: r.personal_email ?? '', phone_ext: r.phone_ext ?? '',
  username: r.username ?? '', employee_code: r.employee_code ?? '', ta_code: r.ta_code ?? '',
  department: r.department, position: r.position ?? '', role_level: r.role_level, manager_id: r.manager_id ?? '',
  start_date: r.start_date ?? '', can_issue_tax_invoice: r.can_issue_tax_invoice, allow_ot_bank: r.allow_ot_bank,
})

const MATRIX: { label: string; cells: ('y' | 'd' | 'v' | 'n')[] }[] = [
  { label: 'จัดการผู้ใช้ / ตั้งค่าระบบ', cells: ['y', 'n', 'n', 'n', 'n'] },
  { label: 'ดูข้อมูลพนักงานทุกแผนก', cells: ['y', 'v', 'n', 'n', 'n'] },
  { label: 'อนุมัติใบลา / ปรับเวลา / OT Bank', cells: ['y', 'y', 'd', 'y', 'n'] },
  { label: 'Digital Logbook / Room Status', cells: ['y', 'y', 'y', 'y', 'y'] },
  { label: 'Work Order แจ้งซ่อม', cells: ['y', 'y', 'y', 'y', 'y'] },
  { label: 'SOP Compliance Report', cells: ['y', 'y', 'd', 'd', 'n'] },
  { label: 'Document Center (ดาวน์โหลด)', cells: ['y', 'y', 'y', 'y', 'y'] },
]
const CELL: Record<string, { t: string; cls: string }> = {
  y: { t: '✓', cls: 'text-success' }, d: { t: 'แผนก', cls: 'text-foreground' }, v: { t: 'ดู', cls: 'text-warning-foreground' }, n: { t: '—', cls: 'text-muted-foreground' },
}

export default function Users() {
  const { user } = useAuth()
  const me = user ? { role: user.role as number, department: user.department as string } : null
  const canEdit = !!me && canEditUsers(me)
  const roles = me ? assignableRoles(me) : []

  const [tab, setTab] = useState<'list' | 'matrix' | 'smtp'>('list')
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [dept, setDept] = useState('')
  const [role, setRole] = useState('')
  const [status, setStatus] = useState('')
  const [editing, setEditing] = useState<{ row: Row | null } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('profiles').select(COLS).order('department').order('full_name')
    if (error) toast.error('โหลดรายชื่อไม่สำเร็จ', { description: error.message })
    setRows((data as Row[]) ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows])
  const counts = useMemo(() => {
    const c = { all: rows.length, active: 0, pending: 0, inactive: 0 }
    for (const r of rows) {
      const s = accountState(r)
      if (s === 'active') c.active++
      else if (s === 'pending') c.pending++
      else c.inactive++
    }
    return c
  }, [rows])

  const shown = rows.filter((r) => {
    if (dept && r.department !== dept) return false
    if (role && String(r.role_level) !== role) return false
    if (status && accountState(r) !== status) return false
    const t = q.trim().toLowerCase()
    if (!t) return true
    return [r.full_name, r.nickname_th, r.employee_code, r.username, r.email, r.position].some((v) => (v ?? '').toLowerCase().includes(t))
  })

  async function call(body: Record<string, unknown>) {
    const { data, error } = await supabase.functions.invoke('admin-users', { body })
    if (error) {
      let msg = error.message
      try {
        const j = await (error as { context?: Response }).context?.json()
        if (j?.error) msg = j.error
      } catch { /* keep message */ }
      throw new Error(msg)
    }
    return data
  }

  async function invite(r: Row) {
    setBusy(true)
    try {
      await call({ action: 'invite', profile_id: r.id, redirect_to: authRedirectUrl() })
      toast.success(`ส่งลิงก์เปิดบัญชีไปที่ ${r.email} แล้ว`)
      await load()
    } catch (e) {
      toast.error('ส่งคำเชิญไม่สำเร็จ', { description: (e as Error).message })
    }
    setBusy(false)
  }

  async function resetLink(r: Row) {
    setBusy(true)
    try {
      await call({ action: 'reset', profile_id: r.id, redirect_to: authRedirectUrl() })
      toast.success(`ส่งลิงก์ตั้งรหัสผ่านใหม่ไปที่ ${r.email} แล้ว`)
    } catch (e) {
      toast.error('ส่งลิงก์ไม่สำเร็จ', { description: (e as Error).message })
    }
    setBusy(false)
  }

  async function toggleActive(r: Row) {
    const next = !r.is_active
    if (!next && !window.confirm(`ปิดใช้งานบัญชี ${r.full_name}?\nข้อมูลลา/OT ยังอยู่ครบ และเปิดกลับได้ภายหลัง`)) return
    setBusy(true)
    try {
      await call({ action: 'set_active', profile_id: r.id, active: next })
      toast.success(next ? 'เปิดใช้งานบัญชีแล้ว' : 'ปิดใช้งานบัญชีแล้ว')
      await load()
    } catch (e) {
      toast.error('ทำรายการไม่สำเร็จ', { description: (e as Error).message })
    }
    setBusy(false)
  }

  if (!user) return null

  return (
    <div>
      <PageHeader
        title="จัดการผู้ใช้ (User Management)"
        description={canEdit ? 'สร้าง แก้ไข ปิดใช้งานบัญชี และกำหนด Role / แผนก / สิทธิ์รายบุคคล' : 'ดูรายชื่อผู้ใช้ทั้งหมด (อ่านอย่างเดียว)'}
        actions={canEdit && <Button className="h-11" onClick={() => setEditing({ row: null })}><Plus /> เพิ่มผู้ใช้</Button>}
      />

      <div role="tablist" className="mb-4 inline-flex gap-1 rounded-lg bg-muted p-1">
        {([['list', 'รายการผู้ใช้'], ['matrix', 'สิทธิ์ตาม Role'], ...(me?.role === 1 ? [['smtp', 'ตั้งค่าอีเมล']] : [])] as ['list' | 'matrix' | 'smtp', string][]).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`min-h-10 rounded-md px-4 text-sm ${tab === k ? 'bg-card font-semibold text-primary shadow-sm' : 'text-muted-foreground'}`}>{l}</button>
        ))}
      </div>

      {tab === 'smtp' ? (
        <SmtpSettings />
      ) : tab === 'matrix' ? (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <table className="w-full min-w-[720px] text-sm">
              <thead><tr className="bg-surface text-left text-xs text-muted-foreground">
                <th className="px-5 py-3">ความสามารถ</th>
                {ROLES.map((r) => <th key={r.level} className="px-3 py-3 text-center">{r.level} {ROLE_SHORT[r.level]}</th>)}
              </tr></thead>
              <tbody>
                {MATRIX.map((m) => (
                  <tr key={m.label} className="border-t">
                    <td className="px-5 py-3">{m.label}</td>
                    {m.cells.map((c, i) => <td key={i} className={`px-3 py-3 text-center text-xs font-semibold ${CELL[c].cls}`}>{CELL[c].t}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="border-t bg-surface px-5 py-3 text-xs text-muted-foreground">✓ ทำได้ทั้งหมด · แผนก = เฉพาะแผนกตัวเอง · ดู = อ่านอย่างเดียว · — = ไม่มีสิทธิ์ · สิทธิ์รายบุคคล (ออกใบกำกับภาษี, OT Bank) ตั้งในฟอร์มผู้ใช้ ไม่ขึ้นกับ Role</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[['ผู้ใช้ทั้งหมด', counts.all, ''], ['ใช้งานอยู่', counts.active, 'active'], ['รอเปิดบัญชี', counts.pending, 'pending'], ['ปิดใช้งาน', counts.inactive, 'inactive']].map(([l, n, s]) => (
              <button key={l as string} onClick={() => setStatus(s as string)} className={`rounded-xl border bg-card p-3 text-left ${status === s ? 'ring-2 ring-primary' : ''}`}>
                <div className="text-xs text-muted-foreground">{l}</div>
                <div className="font-display text-2xl text-primary">{n}</div>
              </button>
            ))}
          </div>

          <div className="mb-3 flex flex-wrap gap-2">
            <div className="relative min-w-60 flex-1">
              <Search className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground" />
              <Input aria-label="ค้นหา" className="h-11 pl-9" placeholder="ค้นหาชื่อ / รหัส / username / อีเมล" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <select aria-label="แผนก" className={`${sel} w-auto`} value={dept} onChange={(e) => setDept(e.target.value)}>
              <option value="">ทุกแผนก</option>{DEPARTMENTS.map((d) => <option key={d}>{d}</option>)}
            </select>
            <select aria-label="Role" className={`${sel} w-auto`} value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="">ทุก Role</option>{ROLES.map((r) => <option key={r.level} value={r.level}>{r.level} {ROLE_SHORT[r.level]}</option>)}
            </select>
          </div>

          <Card>
            <CardContent className="overflow-x-auto p-0">
              <table className="w-full min-w-[900px] text-sm">
                <thead><tr className="bg-surface text-left text-xs text-muted-foreground">
                  <th className="px-5 py-3">ผู้ใช้</th><th className="px-3 py-3">รหัส / Username</th><th className="px-3 py-3">แผนก · ตำแหน่ง</th>
                  <th className="px-3 py-3">Role</th><th className="px-3 py-3">หัวหน้างาน</th><th className="px-3 py-3">สถานะ</th><th className="px-5 py-3 text-right">จัดการ</th>
                </tr></thead>
                <tbody>
                  {loading && <tr><td colSpan={7} className="px-5 py-8 text-center text-muted-foreground">กำลังโหลด…</td></tr>}
                  {!loading && shown.length === 0 && <tr><td colSpan={7} className="px-5 py-8 text-center text-muted-foreground">ไม่พบผู้ใช้ตามเงื่อนไข</td></tr>}
                  {shown.map((r) => {
                    const st = STATE_LABEL[accountState(r)]
                    const editable = !!me && canEditTarget(me, r.role_level)
                    return (
                      <tr key={r.id} className="border-t">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-3">
                            <Avatar name={r.full_name} path={r.avatar_thumb_path} className="size-9" />
                            <div className="min-w-0"><div className="font-medium">{r.full_name}{r.nickname_th && <span className="text-muted-foreground"> ({r.nickname_th})</span>}</div>
                              <div className="text-xs text-muted-foreground">{r.email ?? '—'}</div></div>
                          </div>
                        </td>
                        <td className="px-3 py-3"><div>{r.employee_code ?? '—'}</div><div className="text-xs text-muted-foreground">{r.username ?? ''}</div></td>
                        <td className="px-3 py-3"><div>{r.department}</div><div className="text-xs text-muted-foreground">{r.position ?? ''}</div></td>
                        <td className="px-3 py-3"><Badge className={ROLE_CLS[r.role_level]}>{r.role_level} {ROLE_SHORT[r.role_level]}</Badge></td>
                        <td className="px-3 py-3 text-muted-foreground">{r.manager_id ? (byId.get(r.manager_id)?.full_name ?? '—') : '—'}</td>
                        <td className={`px-3 py-3 ${st.cls}`}>● {st.text}</td>
                        <td className="whitespace-nowrap px-5 py-3 text-right">
                          {editable && canEdit ? (
                            <div className="flex justify-end gap-1">
                              <Button size="sm" variant="outline" className="h-9" onClick={() => setEditing({ row: r })}><Pencil /> แก้ไข</Button>
                              {!r.auth_user_id && r.is_active && <Button size="icon" variant="outline" className="size-9" aria-label="ส่งคำเชิญเปิดบัญชี" title="ส่งคำเชิญเปิดบัญชี" disabled={busy || !r.email} onClick={() => invite(r)}><MailPlus /></Button>}
                              {r.auth_user_id && <Button size="icon" variant="outline" className="size-9" aria-label="ส่งลิงก์รีเซ็ตรหัสผ่าน" title="ส่งลิงก์รีเซ็ตรหัสผ่าน" disabled={busy || !r.email} onClick={() => resetLink(r)}><KeyRound /></Button>}
                              {r.id !== user.id && <Button size="icon" variant="outline" className="size-9" aria-label={r.is_active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'} title={r.is_active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'} disabled={busy} onClick={() => toggleActive(r)}><Power /></Button>}
                            </div>
                          ) : <span className="text-xs text-muted-foreground">—</span>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <p className="border-t bg-surface px-5 py-3 text-xs text-muted-foreground">แสดง {shown.length} จาก {rows.length} คน</p>
            </CardContent>
          </Card>
        </>
      )}

      {editing && me && (
        <UserForm
          row={editing.row}
          people={rows}
          roles={roles}
          onClose={() => setEditing(null)}
          onSaved={async (id, sendInvite) => {
            setEditing(null)
            await load()
            if (sendInvite) {
              const r = (await supabase.from('profiles').select(COLS).eq('id', id).maybeSingle()).data as Row | null
              if (r) await invite(r)
            }
          }}
        />
      )}
    </div>
  )
}

function UserForm({ row, people, roles, onClose, onSaved }: {
  row: Row | null
  people: Row[]
  roles: number[]
  onClose: () => void
  onSaved: (id: string, sendInvite: boolean) => void | Promise<void>
}) {
  const [f, setF] = useState<Form>(row ? toForm(row) : EMPTY)
  const [invite, setInvite] = useState(true)
  const [saving, setSaving] = useState(false)
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((c) => ({ ...c, [k]: v }))
  const bosses = people.filter((p) => p.role_level <= 4 && p.is_active && p.id !== row?.id)
  const text = (k: keyof Form, label: string, ph = '') => (
    <label className="block"><span className="mb-1 block text-sm font-medium">{label}</span>
      <Input className="h-11" placeholder={ph} value={f[k] as string} onChange={(e) => set(k, e.target.value as never)} /></label>
  )

  async function save() {
    const err = validateDraft({ ...f, role_level: Number(f.role_level) }, roles)
    if (err) return void toast.error(err)
    setSaving(true)
    const payload = {
      first_name_th: f.first_name_th.trim(), last_name_th: f.last_name_th.trim(), nickname_th: f.nickname_th.trim() || null,
      first_name_en: f.first_name_en.trim() || null, last_name_en: f.last_name_en.trim() || null,
      full_name: `${f.first_name_th.trim()} ${f.last_name_th.trim()}`,
      email: f.email.trim().toLowerCase(), personal_email: f.personal_email.trim() || null, phone_ext: f.phone_ext.trim() || null,
      username: f.username.trim().toLowerCase(), employee_code: f.employee_code.trim() || null, ta_code: f.ta_code.trim() || null,
      department: f.department, position: f.position.trim() || null, role_level: Number(f.role_level),
      manager_id: f.manager_id || null, start_date: f.start_date || null,
      can_issue_tax_invoice: f.can_issue_tax_invoice, allow_ot_bank: f.allow_ot_bank,
    }
    const res = row
      ? await supabase.from('profiles').update(payload).eq('id', row.id).select('id').single()
      : await supabase.from('profiles').insert(payload).select('id').single()
    setSaving(false)
    if (res.error) {
      const dup = res.error.code === '23505'
      return void toast.error(dup ? 'อีเมล / Username / รหัสพนักงานซ้ำกับผู้ใช้อื่น' : 'บันทึกไม่สำเร็จ', { description: dup ? undefined : res.error.message })
    }
    toast.success(row ? 'บันทึกการแก้ไขแล้ว' : 'เพิ่มผู้ใช้แล้ว')
    await onSaved((res.data as { id: string }).id, !row && invite)
  }

  const check = (k: 'can_issue_tax_invoice' | 'allow_ot_bank', label: string) => (
    <label className="flex min-h-11 items-center gap-3 text-sm">
      <input type="checkbox" className="size-5 accent-primary" checked={f[k]} onChange={(e) => set(k, e.target.checked)} />{label}</label>
  )

  return (
    <Modal title={row ? `แก้ไขผู้ใช้: ${row.full_name}` : 'เพิ่มผู้ใช้ใหม่'}
      description={row ? undefined : 'ระบบส่งลิงก์ให้ผู้ใช้ตั้งรหัสผ่านเอง Admin ไม่ต้องรู้รหัสผ่าน'} onClose={onClose} persistent
      footer={<><Button variant="outline" className="h-11" onClick={onClose}>ยกเลิก</Button><Button className="h-11" disabled={saving} onClick={save}>{saving ? 'กำลังบันทึก…' : row ? 'บันทึก' : invite ? 'บันทึกและส่งลิงก์เปิดบัญชี' : 'บันทึก'}</Button></>}>
      <div className="space-y-5">
        <section>
          <h3 className="mb-2 text-sm font-semibold text-primary">ข้อมูลส่วนตัว</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {text('first_name_th', 'ชื่อ (ไทย) *')}{text('last_name_th', 'นามสกุล (ไทย) *')}
            {text('first_name_en', 'First name (EN)')}{text('last_name_en', 'Last name (EN)')}
            {text('nickname_th', 'ชื่อเล่น')}{text('phone_ext', 'เบอร์ภายใน / โทรศัพท์')}
            {text('personal_email', 'อีเมลส่วนตัว')}
          </div>
        </section>
        <section>
          <h3 className="mb-2 text-sm font-semibold text-primary">งานและสายบังคับบัญชา</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {text('employee_code', 'รหัสพนักงาน')}{text('ta_code', 'รหัสเครื่องสแกน (TA code)')}
            <label className="block"><span className="mb-1 block text-sm font-medium">แผนก *</span>
              <select className={sel} value={f.department} onChange={(e) => set('department', e.target.value)}>{DEPARTMENTS.map((d) => <option key={d}>{d}</option>)}</select></label>
            {text('position', 'ตำแหน่ง')}
            <label className="block"><span className="mb-1 block text-sm font-medium">หัวหน้างาน (ผู้อนุมัติ)</span>
              <select className={sel} value={f.manager_id} onChange={(e) => set('manager_id', e.target.value)}>
                <option value="">— ไม่ระบุ —</option>{bosses.map((p) => <option key={p.id} value={p.id}>{p.full_name} · {p.department}</option>)}</select></label>
            <label className="block"><span className="mb-1 block text-sm font-medium">วันเริ่มงาน</span>
              <Input type="date" className="h-11" value={f.start_date} onChange={(e) => set('start_date', e.target.value)} /></label>
          </div>
        </section>
        <section>
          <h3 className="mb-2 text-sm font-semibold text-primary">บัญชีเข้าสู่ระบบ</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block"><span className="mb-1 block text-sm font-medium">อีเมลเข้าสู่ระบบ *</span>
              <Input className="h-11" value={f.email} onChange={(e) => set('email', e.target.value)}
                onBlur={() => { if (!f.username) { const u = suggestUsername(f.email); if (u) set('username', u) } }} /></label>
            {text('username', 'Username * (พิมพ์เล็ก a-z 0-9 . _ -)')}
          </div>
          {!row && <label className="mt-2 flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" className="size-5 accent-primary" checked={invite} onChange={(e) => setInvite(e.target.checked)} />ส่งลิงก์ตั้งรหัสผ่านทางอีเมลทันที (แนะนำ)</label>}
        </section>
        <section>
          <h3 className="mb-2 text-sm font-semibold text-primary">Role และสิทธิ์</h3>
          <label className="block"><span className="mb-1 block text-sm font-medium">Role *</span>
            <select className={sel} value={f.role_level} onChange={(e) => set('role_level', Number(e.target.value))}>
              {ROLES.filter((r) => roles.includes(r.level) || r.level === row?.role_level).map((r) => (
                <option key={r.level} value={r.level} disabled={!roles.includes(r.level)}>{r.level} {r.label}</option>
              ))}
            </select>
            <span className="mt-1 block text-xs text-muted-foreground">{ROLES.find((r) => r.level === Number(f.role_level))?.description}</span>
          </label>
          <div className="mt-2">
            {check('can_issue_tax_invoice', 'ออกใบกำกับภาษีเต็มรูปแบบได้')}
            {check('allow_ot_bank', 'เปิดสิทธิ์ OT Bank')}
          </div>
        </section>
      </div>
    </Modal>
  )
}
