import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Database, LogIn, LogOut, Wand2 } from 'lucide-react'

import PageHeader from '@/components/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAuth } from '@/context/AuthContext'
import { fmtDate, fmtTime, hoursBetween, isoDate } from '@/lib/format'
import { LATE_ALLOWANCE_MINUTES } from '@/data/hr'
import { departmentScope } from '@/types'
import { supabase } from '@/lib/supabase'
import { periodFor } from '@/lib/shifts'
import { useShiftTypes } from '@/lib/useShiftTypes'
import { cn } from '@/lib/utils'
import type { AttendanceLog } from '@/types/db'

import ShiftCalendar from './shifts/ShiftCalendar'
import ShiftPlanner from './shifts/ShiftPlanner'

const STATUS: Record<AttendanceLog['status'], { label: string; variant: 'success' | 'warning' | 'destructive' | 'secondary' | 'outline' }> = {
  present: { label: 'ปกติ', variant: 'success' },
  late: { label: 'สาย', variant: 'warning' },
  absent: { label: 'ขาด', variant: 'destructive' },
  leave: { label: 'ลา', variant: 'secondary' },
  off: { label: 'หยุด', variant: 'outline' },
}

/** Time logs follow the payroll period (21st to 20th of next month). */
function monthRange() {
  const p = periodFor(isoDate())
  return { from: p.start, to: p.end }
}

export default function Attendance() {
  const { user } = useAuth()
  const [tab, setTab] = useState<'log' | 'calendar' | 'plan'>('log')
  if (!user) return null

  const tabs: [typeof tab, string][] = [
    ['log', 'บันทึกเวลา'],
    ['calendar', 'ปฏิทินกะของฉัน'],
    ...(user.role <= 3 ? ([['plan', 'จัดตารางกะแผนก']] as [typeof tab, string][]) : []),
  ]

  return (
    <div>
      <div className="mb-5 flex gap-1 overflow-x-auto rounded-lg border bg-card p-1">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              'shrink-0 rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
              tab === key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'log' && <TimeLog />}
      {tab === 'calendar' && <ShiftCalendar />}
      {tab === 'plan' && <ShiftPlanner />}
    </div>
  )
}

function TimeLog() {
  const { user } = useAuth()
  const { byCode } = useShiftTypes()
  const canSeeTeam = !!user && user.role <= 3
  const [scope, setScope] = useState<'me' | 'team'>('me')
  const [rows, setRows] = useState<AttendanceLog[]>([])
  const [busy, setBusy] = useState(false)
  const today = isoDate()

  const load = useCallback(async () => {
    if (!user) return
    const { from, to } = monthRange()
    let q = supabase
      .from('attendance_logs')
      .select('*, employee:profiles!employee_id(full_name, department)')
      .gte('work_date', from)
      .lte('work_date', to)
      .order('work_date', { ascending: false })
      .limit(300)
    if (scope === 'me') q = q.eq('employee_id', user.id)
    const { data } = await q
    let list = (data as AttendanceLog[]) ?? []
    if (scope === 'team' && user.role === 3) list = list.filter((r) => departmentScope(user.department).includes(r.employee?.department ?? ''))
    setRows(list)
  }, [user, scope])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  if (!user) return null
  const myLate = rows.filter((r) => r.employee_id === user.id).reduce((sum, r) => sum + (r.late_minutes ?? 0), 0)
  const lateExcess = Math.max(0, myLate - LATE_ALLOWANCE_MINUTES)
  const myToday = rows.find((r) => r.employee_id === user.id && r.work_date === today)

  async function clockIn() {
    if (!user) return
    setBusy(true)
    const now = new Date()
    // Late = clocking in after the start time of today's assigned shift (default: office 08:30).
    const { data: assigned } = await supabase
      .from('shift_assignments')
      .select('shift_code')
      .eq('employee_id', user.id)
      .eq('work_date', today)
      .limit(1)
    const shiftCode = (assigned as { shift_code: string }[] | null)?.[0]?.shift_code ?? 'OFFICE'
    const shift = byCode[shiftCode]
    // An approved time adjustment for today replaces the shift's normal start time.
    const { data: adj } = await supabase
      .from('schedule_requests')
      .select('start_time')
      .eq('employee_id', user.id)
      .eq('kind', 'time_adjust')
      .eq('status', 'approved')
      .eq('work_date', today)
      .limit(1)
    const startTime = (adj as { start_time: string | null }[] | null)?.[0]?.start_time ?? shift?.start_time ?? '08:30'
    const [sh, sm] = startTime.split(':').map(Number)
    const [nh, nm] = now
      .toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Bangkok' })
      .split(':')
      .map(Number)
    // Late the moment the clock-in passes the start time; the minutes count toward the period allowance.
    const lateMinutes = shift?.is_off ? 0 : Math.max(0, nh * 60 + nm - (sh * 60 + sm))
    const isLate = lateMinutes > 0
    const { error } = await supabase.from('attendance_logs').upsert(
      {
        employee_id: user.id,
        work_date: today,
        shift_code: shiftCode,
        clock_in: now.toISOString(),
        status: isLate ? 'late' : 'present',
        late_minutes: lateMinutes,
        source: 'manual',
      },
      { onConflict: 'employee_id,work_date' },
    )
    setBusy(false)
    if (error) toast.error('ลงเวลาเข้าไม่สำเร็จ', { description: error.message })
    else toast.success('ลงเวลาเข้างานแล้ว')
    load()
  }

  async function clockOut() {
    if (!user) return
    setBusy(true)
    const { error } = await supabase
      .from('attendance_logs')
      .update({ clock_out: new Date().toISOString() })
      .eq('employee_id', user.id)
      .eq('work_date', today)
    setBusy(false)
    if (error) toast.error('ลงเวลาออกไม่สำเร็จ', { description: error.message })
    else toast.success('ลงเวลาออกงานแล้ว')
    load()
  }

  async function seedSample() {
    if (!user) return
    setBusy(true)
    const records = []
    for (let i = 1; i <= 14; i++) {
      const d = new Date()
      d.setDate(d.getDate() - i)
      if (d.getDay() === 0 || d.getDay() === 6) continue
      const date = isoDate(d)
      const late = i % 5 === 0
      records.push({
        employee_id: user.id,
        work_date: date,
        shift_code: 'M',
        clock_in: `${date}T0${late ? '7:25' : '6:52'}:00+07:00`,
        clock_out: `${date}T15:08:00+07:00`,
        status: late ? 'late' : 'present',
        late_minutes: late ? 25 : 0,
        source: 'sample',
      })
    }
    const { error } = await supabase.from('attendance_logs').upsert(records, { onConflict: 'employee_id,work_date' })
    setBusy(false)
    if (error) toast.error('สร้างข้อมูลตัวอย่างไม่สำเร็จ', { description: error.message })
    else toast.success(`เพิ่มข้อมูลตัวอย่าง ${records.length} วัน`)
    load()
  }

  return (
    <div>
      <PageHeader
        title="ลงเวลาเข้า-ออกงาน"
        description={`บันทึกเวลาทำงานรอบ ${periodFor(today).label}`}
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={clockIn} disabled={busy || !!myToday?.clock_in}>
              <LogIn /> เข้างาน
            </Button>
            <Button variant="accent" onClick={clockOut} disabled={busy || !myToday?.clock_in || !!myToday?.clock_out}>
              <LogOut /> ออกงาน
            </Button>
          </div>
        }
      />

      {canSeeTeam && (
        <div className="mb-4 inline-flex rounded-lg border bg-card p-1">
          {(
            [
              ['me', 'ของฉัน'],
              ['team', user.role === 3 ? 'ทั้งแผนก' : 'ทุกแผนก'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setScope(key)}
              className={cn(
                'rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
                scope === key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {scope === 'me' && (
        <Card className="mb-4 gap-1 py-3">
          <CardContent className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <div>
              <p className="text-xs text-muted-foreground">สายสะสมรอบนี้ ({periodFor(today).label})</p>
              <p className="font-heading text-2xl text-primary">
                {myLate} <span className="text-sm font-normal text-muted-foreground">/ {LATE_ALLOWANCE_MINUTES} นาที</span>
              </p>
            </div>
            <div className="h-2 min-w-32 flex-1 overflow-hidden rounded-full bg-muted">
              <div
                className={cn('h-full rounded-full', lateExcess > 0 ? 'bg-destructive' : 'bg-accent')}
                style={{ width: `${Math.min(100, (myLate / LATE_ALLOWANCE_MINUTES) * 100)}%` }}
              />
            </div>
            <p className={cn('text-sm', lateExcess > 0 ? 'font-medium text-destructive' : 'text-muted-foreground')}>
              {lateExcess > 0
                ? `เกินสิทธิ์ ${lateExcess} นาที ฝ่ายบุคคลจะพิจารณาหักเงิน`
                : `ยังไม่ถูกหักเงิน (เหลือสิทธิ์ ${LATE_ALLOWANCE_MINUTES - myLate} นาที)`}
            </p>
          </CardContent>
        </Card>
      )}

      <Card className="mb-4">
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>วันที่</TableHead>
                {scope === 'team' && <TableHead>พนักงาน</TableHead>}
                <TableHead>กะ</TableHead>
                <TableHead>เข้า</TableHead>
                <TableHead>ออก</TableHead>
                <TableHead>ชั่วโมง</TableHead>
                <TableHead>สถานะ</TableHead>
                <TableHead>สาย (นาที)</TableHead>
                <TableHead>แหล่งข้อมูล</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const h = hoursBetween(r.clock_in, r.clock_out)
                return (
                  <TableRow key={r.id}>
                    <TableCell>{fmtDate(r.work_date)}</TableCell>
                    {scope === 'team' && (
                      <TableCell>
                        {r.employee?.full_name}
                        <span className="block text-xs text-muted-foreground">{r.employee?.department}</span>
                      </TableCell>
                    )}
                    <TableCell>{r.shift_code ?? '-'}</TableCell>
                    <TableCell>{fmtTime(r.clock_in)}</TableCell>
                    <TableCell>{fmtTime(r.clock_out)}</TableCell>
                    <TableCell>{h === null ? '-' : h.toFixed(1)}</TableCell>
                    <TableCell>
                      <Badge variant={STATUS[r.status].variant}>{STATUS[r.status].label}</Badge>
                    </TableCell>
                    <TableCell>{r.late_minutes > 0 ? r.late_minutes : '-'}</TableCell>
                    <TableCell className="text-muted-foreground">{r.source}</TableCell>
                  </TableRow>
                )
              })}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={9} className="py-10 text-center">
                    <p className="text-muted-foreground">ยังไม่มีข้อมูลการลงเวลาในรอบนี้</p>
                    {scope === 'me' && (
                      <Button variant="outline" size="sm" className="mt-3" onClick={seedSample} disabled={busy}>
                        <Wand2 /> เพิ่มข้อมูลตัวอย่าง 2 สัปดาห์
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Database className="size-4 text-accent" /> โครงสร้างข้อมูลสำหรับเชื่อม MS SQL
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>
            ตาราง <code className="rounded bg-muted px-1.5 py-0.5 text-foreground">attendance_logs</code> เตรียมคอลัมน์ไว้รับข้อมูลจากเครื่องสแกนหรือ MS SQL:
          </p>
          <ul className="list-inside list-disc space-y-1">
            <li>
              <code className="text-foreground">source</code> ที่มาของข้อมูล (manual / sample / mssql)
            </li>
            <li>
              <code className="text-foreground">external_ref</code> รหัสอ้างอิงของแถวต้นทางใน MS SQL ใช้กันซ้ำตอน sync
            </li>
            <li>
              <code className="text-foreground">employee_id</code> เชื่อมกับ <code className="text-foreground">profiles.employee_code</code> ของพนักงาน
            </li>
          </ul>
        </CardContent>
      </Card>
    </div>
  )
}
