import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Check, Clock, Send, Sun, X } from 'lucide-react'

import LineFlexPreview from '@/components/LineFlexPreview'
import type { LinePreviewData } from '@/components/LineFlexPreview'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/context/AuthContext'
import { fmtDate, isoDate } from '@/lib/format'
import { durationHours } from '@/lib/leaveCalc'
import { departmentScope } from '@/types'
import { supabase } from '@/lib/supabase'
import { hhmm, useShiftTypes } from '@/lib/useShiftTypes'
import type { LeaveStatus, ScheduleRequest, ScheduleRequestKind, ShiftAssignment } from '@/types/db'

export const KIND_LABEL: Record<ScheduleRequestKind, string> = {
  dayoff_swap: 'เปลี่ยนวันหยุด',
  dayoff_bank: 'เก็บวันหยุด (ทำงานในวันหยุด)',
  dayoff_use: 'ใช้วันหยุดที่เก็บไว้',
  time_adjust: 'ปรับเวลาเข้า-ออกงาน / เก็บชั่วโมง',
}

const KIND_HELP: Record<ScheduleRequestKind, string> = {
  dayoff_swap: 'ย้ายวันหยุดตามตารางกะ จากวันหยุดเดิมไปเป็นวันอื่น เมื่ออนุมัติ ตารางกะจะสลับให้อัตโนมัติ',
  dayoff_bank: 'ทำงานในวันหยุดตามตารางกะ แล้วเก็บเป็นวันหยุดสะสมไว้ใช้ภายหลัง',
  dayoff_use: 'ใช้วันหยุดสะสมหยุดในวันทำงาน เมื่ออนุมัติ วันนั้นจะเป็นวันหยุดในตารางกะ',
  time_adjust:
    'แจ้งเวลาเข้า-ออกที่ต่างจากปกติ ถ้าทำงานเกินเวลาจะเก็บชั่วโมงไว้ ถ้าเข้าสายหรือออกก่อนจะหักจากชั่วโมงที่เก็บไว้ (เก็บชั่วโมงเพื่อชดเชยเท่านั้น ไม่นับเป็น OT)',
}

const STATUS_BADGE: Record<LeaveStatus, { label: string; variant: 'warning' | 'success' | 'destructive' | 'outline' }> = {
  pending: { label: 'รออนุมัติ', variant: 'warning' },
  approved: { label: 'อนุมัติแล้ว', variant: 'success' },
  rejected: { label: 'ไม่อนุมัติ', variant: 'destructive' },
  cancelled: { label: 'ยกเลิก', variant: 'outline' },
}

const signed = (n: number, unit: string) => `${n > 0 ? '+' : ''}${Number(n.toFixed(2))} ${unit}`

export function describeRequest(r: ScheduleRequest) {
  switch (r.kind) {
    case 'dayoff_swap':
      return `ย้ายวันหยุด ${fmtDate(r.work_date)} → ${r.other_date ? fmtDate(r.other_date) : '-'}`
    case 'dayoff_bank':
      return `ทำงานวันหยุด ${fmtDate(r.work_date)} (${signed(r.days_delta, 'วัน')})`
    case 'dayoff_use':
      return `หยุดชดเชย ${fmtDate(r.work_date)} (${signed(r.days_delta, 'วัน')})`
    case 'time_adjust':
      return `${fmtDate(r.work_date)} ${hhmm(r.start_time)}-${hhmm(r.end_time)} (${signed(r.hours_delta, 'ชม.')})`
  }
}

/** Approving a swap or a banked-day use rewrites the employee's schedule. */
async function applyApproved(r: ScheduleRequest) {
  const dates = [r.work_date, ...(r.other_date ? [r.other_date] : [])]
  const { data } = await supabase.from('shift_assignments').select('*').eq('employee_id', r.employee_id).in('work_date', dates)
  const byDate = Object.fromEntries(((data as ShiftAssignment[]) ?? []).map((a) => [a.work_date, a.shift_code]))
  const rows: { employee_id: string; work_date: string; shift_code: string }[] = []
  if (r.kind === 'dayoff_swap' && r.other_date) {
    // The old day off becomes a working day on the shift of the new day off, which becomes OFF.
    rows.push({ employee_id: r.employee_id, work_date: r.work_date, shift_code: byDate[r.other_date] ?? 'OFFICE' })
    rows.push({ employee_id: r.employee_id, work_date: r.other_date, shift_code: 'OFF' })
  } else if (r.kind === 'dayoff_use') {
    rows.push({ employee_id: r.employee_id, work_date: r.work_date, shift_code: 'OFF' })
  }
  if (rows.length) {
    const { error } = await supabase.from('shift_assignments').upsert(rows, { onConflict: 'employee_id,work_date' })
    if (error) throw error
  }
}

export default function ScheduleRequests() {
  const { user } = useAuth()
  const { byCode } = useShiftTypes()
  const [mine, setMine] = useState<ScheduleRequest[]>([])
  const [preview, setPreview] = useState<LinePreviewData | null>(null)
  const [kind, setKind] = useState<ScheduleRequestKind>('time_adjust')
  const [date, setDate] = useState(isoDate())
  const [otherDate, setOtherDate] = useState(isoDate())
  const [start, setStart] = useState('08:30')
  const [end, setEnd] = useState('18:30')
  const [days, setDays] = useState('1')
  const [reason, setReason] = useState('')
  const [dayCode, setDayCode] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    if (!user) return
    const { data } = await supabase
      .from('schedule_requests')
      .select('*')
      .eq('employee_id', user.id)
      .order('created_at', { ascending: false })
      .limit(100)
    setMine((data as ScheduleRequest[]) ?? [])
  }, [user])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  // The assigned shift for the chosen date drives the standard hours.
  useEffect(() => {
    if (!user) return
    let cancelled = false
    supabase
      .from('shift_assignments')
      .select('shift_code')
      .eq('employee_id', user.id)
      .eq('work_date', date)
      .limit(1)
      .then(({ data }) => {
        if (!cancelled) setDayCode((data as { shift_code: string }[] | null)?.[0]?.shift_code ?? null)
      })
    return () => {
      cancelled = true
    }
  }, [user, date])

  const bank = useMemo(() => {
    const sum = (f: (r: ScheduleRequest) => number, status: LeaveStatus) =>
      mine.filter((r) => r.status === status).reduce((s, r) => s + Number(f(r)), 0)
    const pendingUseHours = mine.filter((r) => r.status === 'pending' && r.hours_delta < 0).reduce((s, r) => s + Number(r.hours_delta), 0)
    const pendingUseDays = mine.filter((r) => r.status === 'pending' && r.days_delta < 0).reduce((s, r) => s + Number(r.days_delta), 0)
    const hours = sum((r) => r.hours_delta, 'approved')
    const dayoffs = sum((r) => r.days_delta, 'approved')
    return { hours, dayoffs, availHours: hours + pendingUseHours, availDays: dayoffs + pendingUseDays }
  }, [mine])

  if (!user) return null
  const stdType = byCode[dayCode ?? 'OFFICE']
  const dayIsOff = !!stdType?.is_off
  const stdHours = stdType && !stdType.is_off && stdType.start_time && stdType.end_time ? durationHours(stdType.start_time, stdType.end_time) : 10
  const delta = kind === 'time_adjust' ? durationHours(start, end) - stdHours : 0

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!user) return
    const base = { employee_id: user.id, kind, work_date: date, reason: reason.trim() || null }
    let row: Record<string, unknown> = base

    if (kind === 'time_adjust') {
      if (dayIsOff) return void toast.error('วันนี้เป็นวันหยุดตามตารางกะ', { description: 'ใช้ "เก็บวันหยุด" หากทำงานในวันหยุด' })
      if (delta < 0 && -delta > bank.availHours + 1e-9)
        return void toast.error('ชั่วโมงที่เก็บไว้ไม่พอ', { description: `ต้องใช้ ${(-delta).toFixed(1)} ชม. แต่มีให้ใช้ ${bank.availHours.toFixed(1)} ชม.` })
      row = { ...base, start_time: start, end_time: end, std_hours: stdHours, hours_delta: Number(delta.toFixed(2)) }
    } else {
      const { data } = await supabase.from('shift_assignments').select('shift_code').eq('employee_id', user.id).eq('work_date', date).limit(1)
      const code = (data as { shift_code: string }[] | null)?.[0]?.shift_code
      const isOffDay = code ? !!byCode[code]?.is_off : false
      if (kind === 'dayoff_swap') {
        if (!isOffDay) return void toast.error('วันที่เลือกไม่ใช่วันหยุดตามตารางกะ', { description: 'เลือกวันหยุดเดิมที่ต้องการย้าย' })
        const { data: o } = await supabase.from('shift_assignments').select('shift_code').eq('employee_id', user.id).eq('work_date', otherDate).limit(1)
        const oc = (o as { shift_code: string }[] | null)?.[0]?.shift_code
        if (!oc || byCode[oc]?.is_off) return void toast.error('วันหยุดใหม่ต้องเป็นวันทำงานตามตารางกะ')
        row = { ...base, other_date: otherDate }
      } else if (kind === 'dayoff_bank') {
        if (!isOffDay) return void toast.error('วันที่เลือกไม่ใช่วันหยุดตามตารางกะ')
        row = { ...base, days_delta: Number(days) }
      } else {
        if (!code || isOffDay) return void toast.error('วันที่เลือกต้องเป็นวันทำงานตามตารางกะ')
        if (Number(days) > bank.availDays + 1e-9)
          return void toast.error('วันหยุดสะสมไม่พอ', { description: `มีให้ใช้ ${bank.availDays} วัน` })
        row = { ...base, days_delta: -Number(days) }
      }
    }

    setSaving(true)
    const { error } = await supabase.from('schedule_requests').insert(row)
    setSaving(false)
    if (error) return void toast.error('ส่งคำขอไม่สำเร็จ', { description: error.message })
    toast.success('ส่งคำขอแล้ว รอหัวหน้าอนุมัติ')
    setPreview({
      to: `LINE ของหัวหน้าแผนก ${user.department}`,
      title: `🗓️ คำขอ${KIND_LABEL[kind]}`,
      rows: [
        { label: 'พนักงาน', value: user.name },
        { label: 'รายการ', value: describeRequest({ ...(row as unknown as ScheduleRequest), hours_delta: Number(row.hours_delta ?? 0), days_delta: Number(row.days_delta ?? 0) }) },
        { label: 'เหตุผล', value: reason.trim() || '-' },
      ],
      button: 'เปิดเพื่อพิจารณา',
    })
    setReason('')
    load()
  }

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <div className="space-y-4 lg:col-span-3">
        <div className="grid grid-cols-2 gap-3">
          <Card className="gap-1 py-3">
            <CardContent>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Clock className="size-3.5" /> คลังชั่วโมงทำงานที่เก็บไว้
              </p>
              <p className="font-heading text-2xl text-primary">{Number(bank.hours.toFixed(1))} ชม.</p>
            </CardContent>
          </Card>
          <Card className="gap-1 py-3">
            <CardContent>
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Sun className="size-3.5" /> วันหยุดสะสม
              </p>
              <p className="font-heading text-2xl text-primary">{Number(bank.dayoffs.toFixed(1))} วัน</p>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">ขอปรับตารางงาน</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label>ประเภทคำขอ</Label>
                <Select value={kind} onValueChange={(v) => setKind(v as ScheduleRequestKind)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(KIND_LABEL) as ScheduleRequestKind[]).map((k) => (
                      <SelectItem key={k} value={k}>
                        {KIND_LABEL[k]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">{KIND_HELP[kind]}</p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="sr-date">
                  {kind === 'dayoff_swap' ? 'วันหยุดเดิม' : kind === 'dayoff_bank' ? 'วันหยุดที่มาทำงาน' : kind === 'dayoff_use' ? 'วันที่ต้องการหยุด' : 'วันที่'}
                </Label>
                <Input id="sr-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              </div>

              {kind === 'dayoff_swap' && (
                <div className="space-y-2">
                  <Label htmlFor="sr-other">วันหยุดใหม่</Label>
                  <Input id="sr-other" type="date" value={otherDate} onChange={(e) => setOtherDate(e.target.value)} required />
                </div>
              )}

              {(kind === 'dayoff_bank' || kind === 'dayoff_use') && (
                <div className="space-y-2">
                  <Label>จำนวนวัน</Label>
                  <Select value={days} onValueChange={setDays}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="1">1 วัน</SelectItem>
                      <SelectItem value="0.5">ครึ่งวัน</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}

              {kind === 'time_adjust' && (
                <>
                  <div className="rounded-lg bg-muted/60 px-3 py-2 text-sm sm:self-end">
                    ตามกะ:{' '}
                    {dayIsOff ? (
                      <span className="font-medium">วันหยุด</span>
                    ) : (
                      <span className="font-medium">
                        {stdType?.name ?? 'ออฟฟิศ'} {hhmm(stdType?.start_time ?? '08:30')}-{hhmm(stdType?.end_time ?? '18:30')} ({stdHours} ชม.)
                      </span>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sr-start">เวลาเข้า</Label>
                    <Input id="sr-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} required />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sr-end">เวลาออก</Label>
                    <Input id="sr-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} required />
                  </div>
                  <p className="text-sm sm:col-span-2">
                    {delta > 0 && <span className="font-medium text-emerald-700">เก็บเข้าคลัง {Number(delta.toFixed(2))} ชม.</span>}
                    {delta < 0 && (
                      <span className={-delta > bank.availHours ? 'font-medium text-destructive' : 'font-medium text-amber-700'}>
                        ใช้จากคลัง {Number((-delta).toFixed(2))} ชม. (มีให้ใช้ {Number(bank.availHours.toFixed(1))} ชม.)
                      </span>
                    )}
                    {delta === 0 && <span className="text-muted-foreground">ชั่วโมงเท่ากับปกติ เปลี่ยนเฉพาะช่วงเวลา</span>}
                  </p>
                </>
              )}

              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="sr-reason">เหตุผล / รายละเอียด</Label>
                <Textarea id="sr-reason" value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-16" />
              </div>
              <div className="flex justify-end sm:col-span-2">
                <Button type="submit" variant="accent" disabled={saving}>
                  <Send /> {saving ? 'กำลังส่ง...' : 'ส่งคำขอ'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">คำขอของฉัน</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ประเภท</TableHead>
                  <TableHead>รายการ</TableHead>
                  <TableHead>สถานะ</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {mine.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>{KIND_LABEL[r.kind]}</TableCell>
                    <TableCell>{describeRequest(r)}</TableCell>
                    <TableCell>
                      <Badge variant={STATUS_BADGE[r.status].variant}>{STATUS_BADGE[r.status].label}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
                {mine.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={3} className="py-8 text-center text-muted-foreground">
                      ยังไม่มีคำขอ
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      <div className="lg:col-span-2">
        {preview ? (
          <LineFlexPreview data={preview} onClose={() => setPreview(null)} />
        ) : (
          <div className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
            เมื่อส่งคำขอหรืออนุมัติ ระบบจะแสดงตัวอย่างข้อความแจ้งเตือนผ่าน LINE ที่นี่ (จำลอง ยังไม่ส่งจริง)
          </div>
        )}
      </div>
    </div>
  )
}

/** Approval queue for department heads (role 1-3). */
export function ScheduleApprovals() {
  const { user } = useAuth()
  const [queue, setQueue] = useState<ScheduleRequest[]>([])
  const [preview, setPreview] = useState<LinePreviewData | null>(null)

  const load = useCallback(async () => {
    if (!user || user.role > 3) return
    const { data } = await supabase
      .from('schedule_requests')
      .select('*, employee:profiles!employee_id(full_name, department)')
      .eq('status', 'pending')
      .order('created_at')
    let rows = (data as ScheduleRequest[]) ?? []
    if (user.role === 3) rows = rows.filter((r) => departmentScope(user.department).includes(r.employee?.department ?? ''))
    setQueue(rows.filter((r) => r.employee_id !== user.id))
  }, [user])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  async function decide(r: ScheduleRequest, status: 'approved' | 'rejected') {
    if (!user) return
    try {
      if (status === 'approved') await applyApproved(r)
      const { error } = await supabase
        .from('schedule_requests')
        .update({ status, approver_id: user.id, decided_at: new Date().toISOString() })
        .eq('id', r.id)
      if (error) throw error
      toast.success(status === 'approved' ? 'อนุมัติแล้ว' : 'ไม่อนุมัติแล้ว')
      setPreview({
        to: `LINE ของ ${r.employee?.full_name ?? 'พนักงาน'}`,
        title: status === 'approved' ? '✅ คำขอได้รับอนุมัติ' : '❌ คำขอไม่ได้รับอนุมัติ',
        rows: [
          { label: 'ประเภท', value: KIND_LABEL[r.kind] },
          { label: 'รายการ', value: describeRequest(r) },
          { label: 'โดย', value: user.name },
        ],
      })
      load()
    } catch (err) {
      toast.error('บันทึกไม่สำเร็จ', { description: err instanceof Error ? err.message : String(err) })
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">คำขอปรับตารางงานรออนุมัติ ({queue.length})</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>พนักงาน</TableHead>
              <TableHead>ประเภท</TableHead>
              <TableHead>รายการ</TableHead>
              <TableHead className="text-right">ดำเนินการ</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {queue.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  <p className="font-medium">{r.employee?.full_name}</p>
                  <p className="text-xs text-muted-foreground">{r.employee?.department}</p>
                </TableCell>
                <TableCell>{KIND_LABEL[r.kind]}</TableCell>
                <TableCell>
                  {describeRequest(r)}
                  {r.reason && <p className="max-w-56 truncate text-xs text-muted-foreground">{r.reason}</p>}
                </TableCell>
                <TableCell className="space-x-2 text-right">
                  <Button size="sm" variant="outline" onClick={() => decide(r, 'rejected')}>
                    <X /> ไม่อนุมัติ
                  </Button>
                  <Button size="sm" onClick={() => decide(r, 'approved')}>
                    <Check /> อนุมัติ
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            {queue.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                  ไม่มีคำขอรออนุมัติ
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        {preview && <LineFlexPreview data={preview} onClose={() => setPreview(null)} />}
      </CardContent>
    </Card>
  )
}
