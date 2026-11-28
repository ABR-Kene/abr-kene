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
import { useOtBank } from '@/lib/useOtBank'
import { toWorkDays } from '@/utils/otBank'
import { supabase } from '@/lib/supabase'
import { hhmm, useShiftTypes } from '@/lib/useShiftTypes'
import { cn } from '@/lib/utils'
import { tenureText } from '@/utils/leaveCalculator'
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
  const ot = useOtBank(user?.id)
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

        {/* OT Bank (only for people with the right enabled) */}
        {ot.allowed && (
          <Card className="border-t-4 border-t-accent">
            <CardHeader>
              <CardTitle className="text-base">OT Bank</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground">ยอดชั่วโมงคงเหลือที่ใช้ได้</p>
              <p className="font-heading text-4xl font-semibold text-primary">
                {ot.balance.balance}
                <span className="ml-1 text-base font-medium"> ชั่วโมง</span>
              </p>
              <p className="text-sm text-muted-foreground">(≈ {toWorkDays(ot.balance.balance)} วัน เมื่อคิด 8 ชม./วัน)</p>
              {(ot.balance.pendingEarn > 0 || ot.balance.pendingRedeem > 0) && (
                <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  รออนุมัติ: {ot.balance.pendingEarn > 0 && <b>+{ot.balance.pendingEarn} ชม. </b>}
                  {ot.balance.pendingRedeem > 0 && <b>−{ot.balance.pendingRedeem} ชม.</b>}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <Button asChild size="sm" className="min-h-11 flex-1">
                  <Link to="/ot-bank">+ ยื่นเก็บ OT</Link>
                </Button>
                <Button asChild size="sm" variant="outline" className="min-h-11 flex-1" disabled={ot.balance.redeemable <= 0}>
                  <Link to="/ot-bank">ใช้ชั่วโมง OT ชดเชย</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Leave balances */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">วันลาคงเหลือ (ปีนี้)</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border p-3">
              <p className="text-sm text-muted-foreground">ลาพักร้อน (HR คำนวณ)</p>
              {annual.balance.status === 'ok' ? (
                <>
                  <p className="mt-1 font-heading text-3xl text-primary">
                    {annual.balance.availableDays}
                    <span className="ml-1 text-sm font-normal text-muted-foreground">วัน คงเหลือที่ใช้ได้จริง</span>
                  </p>
                  <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full bg-primary" style={{ width: `${annual.balance.totalAccrued ? Math.min(100, (annual.balance.usedDays / annual.balance.totalAccrued) * 100) : 0}%` }} />
                    <div className="h-full bg-accent" style={{ width: `${annual.balance.totalAccrued ? Math.min(100, (annual.balance.pendingDays / annual.balance.totalAccrued) * 100) : 0}%` }} />
                  </div>
                  <dl className="mt-2 grid grid-cols-3 gap-1 text-xs text-muted-foreground">
                    <div>
                      สะสมถึงวันนี้
                      <dd className="font-semibold text-foreground">{annual.balance.totalAccrued}</dd>
                    </div>
                    <div>
                      ใช้แล้ว (อนุมัติ)
                      <dd className="font-semibold text-foreground">{annual.balance.usedDays}</dd>
                    </div>
                    <div>
                      รออนุมัติ
                      <dd className="font-semibold text-amber-700">{annual.balance.pendingDays}</dd>
                    </div>
                  </dl>
                  <p className="mt-1 text-xs text-muted-foreground">
                    เริ่มงาน {fmtDate(annual.balance.startDate)} | อายุงาน {tenureText(annual.balance.tenure)} | เรตปัจจุบัน: {annual.balance.currentRate} วัน/ปี ({annual.balance.source})
                  </p>
                  <button type="button" className="mt-1 text-xs text-primary underline-offset-2 hover:underline" onClick={() => setShowBreakdown((v) => !v)}>
                    {showBreakdown ? 'ซ่อนรายละเอียด' : 'ดูรายละเอียดการคำนวณ'}
                  </button>
                  {showBreakdown && <AnnualLeaveBreakdown balance={annual.balance} />}
                </>
              ) : (
                <p className="mt-2 text-sm text-amber-700">{annual.balance.message}</p>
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
