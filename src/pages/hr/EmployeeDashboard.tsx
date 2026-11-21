import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { CalendarClock, Download, FileText } from 'lucide-react'

import AnnualLeaveBreakdown from '@/components/AnnualLeaveBreakdown'
import Avatar from '@/components/Avatar'
import PageHeader from '@/components/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/context/AuthContext'
import { LEAVE_TYPES } from '@/data/hr'
import { fmtDate, fmtTime, isoDate } from '@/lib/format'
import { addDays, weekStart } from '@/lib/shifts'
import { useAnnualLeave } from '@/lib/useAnnualLeave'
import { supabase } from '@/lib/supabase'
import { hhmm, useShiftTypes } from '@/lib/useShiftTypes'
import { cn } from '@/lib/utils'
import { ROLES } from '@/types'
import type { AttendanceLog, LeaveRequest } from '@/types/db'

const DAY_NAMES = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.']
const MONTHS = ['ต.ค. 2569', 'ก.ย. 2569', 'ส.ค. 2569']
const PAY_NOTE = 'จ่ายเงินเดือนสิ้นเดือน (30/31) ตามรอบ 21-20'

function mondayIndexToday() {
  return (new Date().getDay() + 6) % 7
}

export default function EmployeeDashboard() {
  const { user } = useAuth()
  const [leaves, setLeaves] = useState<LeaveRequest[]>([])
  const [today, setToday] = useState<AttendanceLog | null>(null)
  const [loading, setLoading] = useState(true)
  const [roster, setRoster] = useState<Record<string, string>>({})
  const { byCode } = useShiftTypes()
  const annual = useAnnualLeave(user?.id)
  const [showBreakdown, setShowBreakdown] = useState(false)

  useEffect(() => {
    if (!user) return
    const year = new Date().getFullYear()
    Promise.all([
      supabase
        .from('leave_requests')
        .select('*')
        .eq('employee_id', user.id)
        .gte('start_date', `${year}-01-01`)
        .lte('start_date', `${year}-12-31`),
      supabase
        .from('attendance_logs')
        .select('*')
        .eq('employee_id', user.id)
        .eq('work_date', isoDate())
        .maybeSingle(),
      supabase
        .from('shift_assignments')
        .select('work_date, shift_code')
        .eq('employee_id', user.id)
        .gte('work_date', weekStart(isoDate()))
        .lte('work_date', addDays(weekStart(isoDate()), 6)),
    ]).then(([l, a, w]) => {
      const map: Record<string, string> = {}
      for (const r of (w.data as { work_date: string; shift_code: string }[]) ?? []) map[r.work_date] = r.shift_code
      setRoster(map)
      setLeaves((l.data as LeaveRequest[]) ?? [])
      setToday((a.data as AttendanceLog) ?? null)
      setLoading(false)
    })
  }, [user])

  if (!user) return null
  const role = ROLES.find((r) => r.level === user.role)
  const todayIdx = mondayIndexToday()
  const usedBy = (type: string) =>
    leaves.filter((l) => l.leave_type === type && l.status === 'approved').reduce((s, l) => s + Number(l.days), 0)
  const pending = leaves.filter((l) => l.status === 'pending').length

  return (
    <div>
      <PageHeader title={`สวัสดี คุณ${user.name}`} description="ภาพรวมข้อมูลส่วนตัวของคุณวันนี้" />

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Profile */}
        <Card className="lg:col-span-1">
          <CardContent className="flex items-center gap-4">
            <Avatar name={user.name} path={user.avatarThumb} className="size-16 bg-primary text-2xl text-primary-foreground" />
            <div className="min-w-0">
              <p className="truncate font-heading text-lg font-semibold text-primary">{user.name}</p>
              <p className="text-sm text-muted-foreground">
                {user.position ? `${user.position} · ` : ''}
                {user.department}
              </p>
              <Badge variant="secondary" className="mt-1.5">
                {role?.label}
              </Badge>
            </div>
          </CardContent>
        </Card>

        {/* Today attendance */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <CalendarClock className="size-4 text-accent" /> การลงเวลาวันนี้
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-x-8 gap-y-3">
            <div>
              <p className="text-xs text-muted-foreground">เข้างาน</p>
              <p className="font-heading text-2xl text-primary">{loading ? '…' : fmtTime(today?.clock_in ?? null)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">ออกงาน</p>
              <p className="font-heading text-2xl text-primary">{loading ? '…' : fmtTime(today?.clock_out ?? null)}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">ใบลารออนุมัติ</p>
              <p className="font-heading text-2xl text-primary">{loading ? '…' : pending}</p>
            </div>
            <Button asChild variant="outline" size="sm" className="ml-auto">
              <Link to="/attendance">ไปหน้าลงเวลา</Link>
            </Button>
          </CardContent>
        </Card>

        {/* Leave balances */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">วันลาคงเหลือ (ปีนี้)</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border p-3">
              <p className="text-sm text-muted-foreground">ลาพักร้อน (HR คำนวณ)</p>
              {annual.state.status === 'ok' ? (
                <>
                  <p className="mt-1 font-heading text-3xl text-primary">
                    {annual.remaining}
                    <span className="ml-1 text-sm font-normal text-muted-foreground">วัน คงเหลือ</span>
                  </p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{ width: `${annual.state.accrued ? Math.min(100, (annual.used / annual.state.accrued) * 100) : 0}%` }}
                    />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    สะสมถึงวันนี้ (Accrued) {annual.state.accrued} วัน · สิทธิ์เต็มปี (Annual Quota) {annual.state.fullYearDays} วัน · ใช้ไป {annual.used} วัน
                  </p>
                  <button type="button" className="mt-1 text-xs text-primary underline-offset-2 hover:underline" onClick={() => setShowBreakdown((v) => !v)}>
                    {showBreakdown ? 'ซ่อนรายละเอียด' : 'ดูรายละเอียดการคำนวณ'}
                  </button>
                  {showBreakdown && <AnnualLeaveBreakdown state={annual.state} used={annual.used} />}
                </>
              ) : (
                <p className="mt-2 text-sm text-amber-700">
                  {annual.state.status === 'not_yet' ? `${annual.state.message} ใช้ได้ตั้งแต่ ${fmtDate(annual.state.eligibleFrom)}` : annual.state.message}
                </p>
              )}
            </div>
            {LEAVE_TYPES.filter((t) => t.quota > 0 && t.value !== 'annual').map((t) => {
              const used = usedBy(t.value)
              const left = Math.max(0, t.quota - used)
              return (
                <div key={t.value} className="rounded-lg border p-3">
                  <p className="text-sm text-muted-foreground">{t.label}</p>
                  <p className="mt-1 font-heading text-3xl text-primary">
                    {left}
                    <span className="ml-1 text-sm font-normal text-muted-foreground">/ {t.quota} วัน</span>
                  </p>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (used / t.quota) * 100)}%` }} />
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">ใช้ไปแล้ว {used} วัน</p>
                </div>
              )
            })}
          </CardContent>
        </Card>

        {/* Payslip */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileText className="size-4 text-accent" /> สลิปเงินเดือน
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {MONTHS.map((m) => (
              <div key={m} className="flex items-center justify-between rounded-lg border px-3 py-2">
                <span className="text-sm">{m}</span>
                <Button
                  size="sm"
                  variant="accent"
                  onClick={() => toast.info('ยังไม่ได้เชื่อมระบบเงินเดือน', { description: `ไฟล์สลิป ${m} จะดาวน์โหลดได้เมื่อเชื่อมต่อแล้ว` })}
                >
                  <Download /> ดาวน์โหลด
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Shift schedule */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="text-base">ตารางกะสัปดาห์นี้</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-7 gap-1.5 sm:gap-3">
              {Array.from({ length: 7 }, (_, i) => addDays(weekStart(isoDate()), i)).map((day, i) => {
                const code = roster[day]
                const s = code ? byCode[code] : undefined
                return (
                  <div
                    key={day}
                    className={cn(
                      'min-w-0 rounded-lg border p-2 text-center sm:p-3',
                      i === todayIdx && 'border-accent bg-accent/15',
                      s?.is_off && 'bg-muted/60 text-muted-foreground',
                    )}
                  >
                    <p className="text-xs text-muted-foreground">{DAY_NAMES[i]}</p>
                    <p className="font-heading text-lg text-primary">{!code ? '-' : s?.is_off ? 'หยุด' : code === 'OFFICE' ? 'ออฟ' : code}</p>
                    <p className="hidden truncate text-[11px] text-muted-foreground sm:block">
                      {s && !s.is_off ? `${hhmm(s.start_time)}-${hhmm(s.end_time)}` : ' '}
                    </p>
                  </div>
                )
              })}
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              ดูทั้งรอบ 21-20 ได้ที่เมนูลงเวลา แท็บ "ปฏิทินกะของฉัน" · {PAY_NOTE}
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
