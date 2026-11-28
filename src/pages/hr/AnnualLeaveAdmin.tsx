import { useCallback, useEffect, useState } from 'react'
import { Plus, Save, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

import PageHeader from '@/components/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAuth } from '@/context/AuthContext'
import { isoDate } from '@/lib/format'
import { fetchLeaveConfig } from '@/lib/useAnnualLeave'
import { supabase } from '@/lib/supabase'
import { DEFAULT_LEAVE_CONFIG, computeAnnualLeave, pickRule, rateForYear } from '@/utils/leaveCalculator'
import type { LeaveConfig, TenureRule } from '@/utils/leaveCalculator'

interface Row {
  id: string
  full_name: string
  department: string
  position: string | null
  role_level: number
  start_date: string | null
  custom_annual_quota: number | null
  allow_ot_bank: boolean
  approved: { date: string; days: number }[]
  pending: number
}

const ROLE_NAMES: Record<number, string> = { 1: 'Admin/Dev', 2: 'Executive', 3: 'Manager', 4: 'Supervisor', 5: 'Operation' }
const num = 'h-11 w-20'

/** HR: tenure rules, carry-over policy, and each person's start date / personal rate. */
export default function AnnualLeaveAdmin() {
  const { user } = useAuth()
  const canEdit = !!user && (user.role <= 2 || user.department === 'Human Resource')
  const today = isoDate()
  const [cfg, setCfg] = useState<LeaveConfig>(DEFAULT_LEAVE_CONFIG)
  const [limitCarry, setLimitCarry] = useState(false)
  const [carryCap, setCarryCap] = useState('30')
  const [rows, setRows] = useState<Row[]>([])
  const [edits, setEdits] = useState<Record<string, { start_date: string; quota: string }>>({})

  const load = useCallback(async () => {
    const [c, p, l] = await Promise.all([
      fetchLeaveConfig(),
      supabase.from('profiles').select('id, full_name, department, position, role_level, start_date, custom_annual_quota, allow_ot_bank').order('department').order('full_name'),
      supabase.from('leave_requests').select('employee_id, start_date, days, status').eq('leave_type', 'annual').in('status', ['approved', 'pending']),
    ])
    setCfg(c)
    setLimitCarry(c.carryCap !== null)
    if (c.carryCap !== null) setCarryCap(String(c.carryCap))
    const approved: Record<string, { date: string; days: number }[]> = {}
    const pending: Record<string, number> = {}
    for (const r of (l.data as { employee_id: string; start_date: string; days: number; status: string }[]) ?? []) {
      if (r.status === 'approved') (approved[r.employee_id] ??= []).push({ date: r.start_date, days: Number(r.days) })
      else pending[r.employee_id] = (pending[r.employee_id] ?? 0) + Number(r.days)
    }
    setRows(((p.data as Omit<Row, 'approved' | 'pending'>[]) ?? []).map((r) => ({ ...r, approved: approved[r.id] ?? [], pending: pending[r.id] ?? 0 })))
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  const setRule = (i: number, patch: Partial<TenureRule>) => setCfg((c) => ({ ...c, rules: c.rules.map((r, k) => (k === i ? { ...r, ...patch } : r)) }))

  async function saveConfig() {
    if (!user) return
    const cap = limitCarry ? Number(carryCap) : null
    if (limitCarry && (!Number.isFinite(cap) || (cap as number) < 0)) return void toast.error('เพดานทบข้ามปีไม่ถูกต้อง')
    for (const r of cfg.rules) {
      if (!r.name.trim() || r.base < 0 || r.step < 0 || r.cap < 0) return void toast.error('ตรวจสอบค่าในตารางกฎอีกครั้ง')
    }
    const value = JSON.stringify({ rules: cfg.rules, carryCap: cap })
    const { error } = await supabase.from('app_settings').upsert({ key: 'annual_leave_rules', value, updated_by: user.id, updated_at: new Date().toISOString() })
    if (error) return void toast.error('บันทึกไม่สำเร็จ', { description: error.message })
    toast.success('บันทึกกฎสิทธิ์ลาพักร้อนแล้ว')
    load()
  }

  async function savePerson(r: Row) {
    const e = edits[r.id]
    if (!e) return
    const q = e.quota === '' ? null : Number(e.quota)
    if (q !== null && (Number.isNaN(q) || q < 0 || q > 60 || (q * 2) % 1 !== 0)) return void toast.error('จำนวนวันต้องเป็น 0–60 และเพิ่มทีละ 0.5')
    const { error } = await supabase.from('profiles').update({ start_date: e.start_date || null, custom_annual_quota: q }).eq('id', r.id)
    if (error) return void toast.error('บันทึกไม่สำเร็จ', { description: error.message })
    toast.success(`บันทึกสิทธิ์ของ ${r.full_name} แล้ว`)
    setEdits((m) => {
      const { [r.id]: _omit, ...rest } = m
      void _omit
      return rest
    })
    load()
  }

  async function toggleOt(r: Row, on: boolean) {
    const { error } = await supabase.from('profiles').update({ allow_ot_bank: on }).eq('id', r.id)
    if (error) return void toast.error('บันทึกไม่สำเร็จ', { description: error.message })
    toast.success(`${on ? 'เปิด' : 'ปิด'}สิทธิ์ OT Bank ของ ${r.full_name}`)
    setRows((rs) => rs.map((x) => (x.id === r.id ? { ...x, allow_ot_bank: on } : x)))
  }

  const dis = !canEdit
  return (
    <div className="space-y-5">
      <PageHeader title="สิทธิ์ลาพักร้อน (HR)" description="กำหนดเรตตามระดับและอายุงาน ใช้สิทธิ์ได้ตั้งแต่วันแรก สะสมรายวันถึงวันนี้ ปัดลงทีละ 0.5 วัน" />

      <Card>
        <CardHeader className="flex-row items-center justify-between gap-2">
          <CardTitle className="text-base">ตารางสิทธิ์ตามระดับ / อายุงาน (Tenure Rules)</CardTitle>
          {canEdit && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCfg((c) => ({ ...c, rules: [...c.rules, { id: `r${Date.now()}`, name: 'กฎใหม่', roles: [], positions: [], base: 12, step: 0, cap: 12 }] }))}
            >
              <Plus /> เพิ่มกฎ
            </Button>
          )}
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ชื่อกฎ</TableHead>
                <TableHead>ระดับที่ใช้กฎนี้</TableHead>
                <TableHead>ตำแหน่ง (คั่นด้วย ,)</TableHead>
                <TableHead>ปีที่ 1</TableHead>
                <TableHead>+ต่อปี</TableHead>
                <TableHead>สูงสุด</TableHead>
                <TableHead>ปีที่ 3</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {cfg.rules.map((r, i) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <Input className="h-11 w-40" disabled={dis} value={r.name} aria-label="ชื่อกฎ" onChange={(e) => setRule(i, { name: e.target.value })} />
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1.5">
                      {[1, 2, 3, 4, 5].map((lv) => (
                        <label key={lv} className="flex min-h-9 items-center gap-1 rounded-md border px-2 text-xs">
                          <input
                            type="checkbox"
                            disabled={dis}
                            checked={r.roles.includes(lv)}
                            onChange={(e) => setRule(i, { roles: e.target.checked ? [...r.roles, lv] : r.roles.filter((x) => x !== lv) })}
                          />
                          {ROLE_NAMES[lv]}
                        </label>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Input
                      className="h-11 w-44"
                      disabled={dis}
                      placeholder="เช่น IT Manager"
                      aria-label="ตำแหน่ง"
                      value={r.positions.join(', ')}
                      onChange={(e) => setRule(i, { positions: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })}
                    />
                  </TableCell>
                  {(['base', 'step', 'cap'] as const).map((k) => (
                    <TableCell key={k}>
                      <Input type="number" min="0" step="0.5" className={num} disabled={dis} aria-label={k} value={r[k]} onChange={(e) => setRule(i, { [k]: Number(e.target.value) })} />
                    </TableCell>
                  ))}
                  <TableCell className="font-medium text-primary">{rateForYear(r, 3)} วัน</TableCell>
                  <TableCell>
                    {canEdit && (
                      <Button variant="ghost" size="icon" aria-label="ลบกฎ" onClick={() => setCfg((c) => ({ ...c, rules: c.rules.filter((_, k) => k !== i) }))}>
                        <Trash2 />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <p className="mt-2 text-xs text-muted-foreground">ตำแหน่งที่ตรงคำค้นจะใช้กฎนั้นก่อนระดับ · สูงสุด 0 = ไม่จำกัด · เรตเฉพาะบุคคลด้านล่างใช้แทนตารางนี้</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">การทบวันลาข้ามปี</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg border p-3">
            <span>
              <span className="block text-sm font-medium">จำกัดยอดสะสมข้ามปี</span>
              <span className="text-xs text-muted-foreground">ปิด = ไม่จำกัด (ทบได้ทุกปี) · เปิด = วันที่เหลือเกินเพดานเมื่อขึ้นปีอายุงานใหม่จะถูกตัด</span>
            </span>
            <input type="checkbox" className="size-5 accent-[#253668]" disabled={dis} checked={limitCarry} onChange={(e) => setLimitCarry(e.target.checked)} />
          </label>
          {limitCarry && (
            <div className="flex items-center gap-2 text-sm">
              เพดานทบสูงสุด
              <Input type="number" min="0" step="0.5" className={num} disabled={dis} value={carryCap} onChange={(e) => setCarryCap(e.target.value)} />
              วัน
            </div>
          )}
          {canEdit && (
            <Button onClick={saveConfig}>
              <Save /> บันทึกการตั้งค่า
            </Button>
          )}
        </CardContent>
      </Card>

      <Card className="py-2">
        <CardHeader>
          <CardTitle className="text-base">พนักงานรายคน</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>พนักงาน</TableHead>
                <TableHead>วันเริ่มงาน</TableHead>
                <TableHead>เรตเฉพาะบุคคล (วัน/ปี)</TableHead>
                <TableHead>เรตปัจจุบัน</TableHead>
                <TableHead>สะสมถึงวันนี้</TableHead>
                <TableHead>ใช้แล้ว</TableHead>
                <TableHead>รออนุมัติ</TableHead>
                <TableHead>คงเหลือ</TableHead>
                <TableHead>OT Bank</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const e = edits[r.id]
                const startVal = e ? e.start_date : (r.start_date ?? '')
                const quotaVal = e ? e.quota : (r.custom_annual_quota?.toString() ?? '')
                const b = computeAnnualLeave({
                  startDate: r.start_date,
                  today,
                  customQuota: r.custom_annual_quota === null ? null : Number(r.custom_annual_quota),
                  rule: pickRule(cfg, r.role_level, r.position),
                  carryCap: cfg.carryCap,
                  approved: r.approved,
                  pendingDays: r.pending,
                })
                return (
                  <TableRow key={r.id}>
                    <TableCell>
                      <p className="font-medium">{r.full_name}</p>
                      <p className="text-xs text-muted-foreground">
                        {r.department} · {ROLE_NAMES[r.role_level]}
                      </p>
                    </TableCell>
                    <TableCell>
                      <Input type="date" className="h-11 w-40" disabled={dis} value={startVal} onChange={(ev) => setEdits((m) => ({ ...m, [r.id]: { start_date: ev.target.value, quota: quotaVal } }))} />
                    </TableCell>
                    <TableCell>
                      <Input type="number" step="0.5" min="0" className="h-11 w-24" placeholder="ตามตาราง" disabled={dis} value={quotaVal} onChange={(ev) => setEdits((m) => ({ ...m, [r.id]: { start_date: startVal, quota: ev.target.value } }))} />
                    </TableCell>
                    <TableCell>{b.status === 'ok' ? `${b.currentRate} วัน/ปี` : <Badge variant="outline">{b.status === 'missing' ? 'ข้อมูลไม่ครบ' : 'ยังไม่เริ่มงาน'}</Badge>}</TableCell>
                    <TableCell>{b.status === 'ok' ? `${b.totalAccrued} วัน` : '-'}</TableCell>
                    <TableCell>{b.status === 'ok' ? b.usedDays : '-'}</TableCell>
                    <TableCell>{b.status === 'ok' ? b.pendingDays : '-'}</TableCell>
                    <TableCell className="font-medium">{b.status === 'ok' ? `${b.availableDays} วัน` : '-'}</TableCell>
                    <TableCell>
                      <label className="flex min-h-11 items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          className="size-5 accent-[#253668]"
                          disabled={dis}
                          checked={r.allow_ot_bank}
                          aria-label={`สิทธิ์ OT Bank ${r.full_name}`}
                          onChange={(ev) => toggleOt(r, ev.target.checked)}
                        />
                        {r.allow_ot_bank ? 'เปิด' : 'ปิด'}
                      </label>
                    </TableCell>
                    <TableCell>
                      {e && (
                        <Button size="sm" onClick={() => savePerson(r)}>
                          <Save /> บันทึก
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
