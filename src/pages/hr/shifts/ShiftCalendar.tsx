import { useEffect, useMemo, useState } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, Wallet } from 'lucide-react'

import PageHeader from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useAuth } from '@/context/AuthContext'
import { isoDate } from '@/lib/format'
import { WEEKDAYS_TH, addDays, fmtShort, fmtShortYear, nextPeriod, parseISO, periodFor, prevPeriod, weekStart, weekdayOf } from '@/lib/shifts'
import { supabase } from '@/lib/supabase'
import { hhmm, useShiftTypes } from '@/lib/useShiftTypes'
import { cn } from '@/lib/utils'
import type { ShiftAssignment } from '@/types/db'

import ShiftChip from './ShiftChip'

const MON_FIRST = [1, 2, 3, 4, 5, 6, 0]
const SHORT: Record<string, string> = { OFFICE: 'ออฟ', OFF: 'หยุด' }

export default function ShiftCalendar() {
  const { user } = useAuth()
  const today = isoDate()
  const [period, setPeriod] = useState(() => periodFor(today))
  const [mine, setMine] = useState<Record<string, string>>({})
  const [adjust, setAdjust] = useState<Record<string, { start: string | null; end: string | null }>>({})
  const [loaded, setLoaded] = useState(false)
  const { types, byCode } = useShiftTypes()

  useEffect(() => {
    if (!user) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoaded(false)
    supabase
      .from('shift_assignments')
      .select('*')
      .eq('employee_id', user.id)
      .gte('work_date', period.start)
      .lte('work_date', period.end)
      .then(({ data }) => {
        const map: Record<string, string> = {}
        for (const a of (data as ShiftAssignment[]) ?? []) map[a.work_date] = a.shift_code
        setMine(map)
        setLoaded(true)
      })
    supabase
      .from('schedule_requests')
      .select('work_date, start_time, end_time')
      .eq('employee_id', user.id)
      .eq('kind', 'time_adjust')
      .eq('status', 'approved')
      .gte('work_date', period.start)
      .lte('work_date', period.end)
      .then(({ data }) => {
        const m: Record<string, { start: string | null; end: string | null }> = {}
        for (const r of (data as { work_date: string; start_time: string | null; end_time: string | null }[]) ?? []) m[r.work_date] = { start: r.start_time, end: r.end_time }
        setAdjust(m)
      })
  }, [user, period])

  // Calendar rows: Monday-first weeks covering the period (21st..20th).
  const weeks = useMemo(() => {
    const out: (string | null)[][] = []
    let cur = weekStart(period.start)
    while (cur <= period.end) {
      out.push(Array.from({ length: 7 }, (_, i) => addDays(cur, i)).map((d) => (d >= period.start && d <= period.end ? d : null)))
      cur = addDays(cur, 7)
    }
    return out
  }, [period])

  const summary = useMemo(() => {
    let work = 0
    let off = 0
    let hours = 0
    for (const day of period.days) {
      const t = byCode[mine[day]]
      if (!t) continue
      if (t.is_off) off++
      else {
        work++
        if (t.start_time && t.end_time) {
          const [sh, sm] = t.start_time.split(':').map(Number)
          const [eh, em] = t.end_time.split(':').map(Number)
          hours += (((eh * 60 + em - (sh * 60 + sm)) % 1440) + 1440) % 1440 / 60
        }
      }
    }
    return { work, off, hours, unset: period.days.length - work - off }
  }, [period, mine, byCode])

  return (
    <div>
      <PageHeader title="ปฏิทินตารางกะของฉัน" description="รอบเวลาทำงาน 21 ของเดือน ถึง 20 ของเดือนถัดไป" />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => setPeriod(prevPeriod(period))} aria-label="รอบก่อนหน้า">
            <ChevronLeft />
          </Button>
          <div className="min-w-48 text-center">
            <p className="font-heading font-semibold text-primary">{period.label}</p>
            <p className="text-xs text-muted-foreground">{period.start <= today && today <= period.end ? 'รอบปัจจุบัน' : period.start > today ? 'รอบถัดไป' : 'รอบที่ผ่านมา'}</p>
          </div>
          <Button variant="outline" size="icon" onClick={() => setPeriod(nextPeriod(period))} aria-label="รอบถัดไป">
            <ChevronRight />
          </Button>
          {period.start > today || period.end < today ? (
            <Button variant="ghost" size="sm" onClick={() => setPeriod(periodFor(today))}>
              <CalendarDays /> รอบปัจจุบัน
            </Button>
          ) : null}
        </div>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Wallet className="size-4 text-accent" /> จ่ายเงินเดือน {fmtShortYear(period.payDate)}
        </p>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['วันทำงาน', `${summary.work} วัน`],
          ['วันหยุด', `${summary.off} วัน`],
          ['ชั่วโมงรวมพัก', `${summary.hours.toFixed(0)} ชม.`],
          ['ยังไม่กำหนดกะ', `${summary.unset} วัน`],
        ].map(([label, value]) => (
          <Card key={label} className="gap-1 py-3">
            <CardContent>
              <p className="text-xs text-muted-foreground">{label}</p>
              <p className="font-heading text-xl text-primary">{loaded ? value : '…'}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card className="py-3">
        <CardContent>
          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {MON_FIRST.map((wd) => (
              <p key={wd} className={cn('pb-1 text-center text-xs font-medium text-muted-foreground', (wd === 0 || wd === 6) && 'text-accent')}>
                {WEEKDAYS_TH[wd]}
              </p>
            ))}
            {weeks.flat().map((day, i) => {
              if (!day) return <div key={i} />
              const code = mine[day]
              const t = code ? byCode[code] : undefined
              const { d } = parseISO(day)
              const isToday = day === today
              const wd = weekdayOf(day)
              return (
                <div
                  key={day}
                  className={cn(
                    'flex min-h-16 min-w-0 flex-col gap-1 rounded-lg border p-1 sm:min-h-20 sm:p-2',
                    isToday && 'border-accent ring-2 ring-accent/40',
                    t?.is_off && 'bg-muted/60',
                  )}
                  title={t ? `${t.name} ${t.is_off ? '' : `${hhmm(t.start_time)}-${hhmm(t.end_time)}`}` : 'ยังไม่กำหนดกะ'}
                >
                  <span className={cn('text-xs', (wd === 0 || wd === 6) && 'text-accent', isToday && 'font-bold text-primary')}>
                    {d === 1 || day === period.start ? fmtShort(day) : d}
                  </span>
                  {code ? (
                    <>
                      <ShiftChip type={t} code={SHORT[code] ?? code} className="self-start" />
                      {t && !t.is_off && (
                        <span
                          className={cn(
                            'hidden text-[11px] leading-tight sm:block',
                            adjust[day] ? 'font-medium text-accent' : 'text-muted-foreground',
                          )}
                        >
                          {adjust[day] ? `${hhmm(adjust[day].start)}-${hhmm(adjust[day].end)}` : `${hhmm(t.start_time)}-${hhmm(t.end_time)}`}
                        </span>
                      )}
                      {adjust[day] && <span className="size-1.5 rounded-full bg-accent sm:hidden" title="ปรับเวลา" />}
                    </>
                  ) : (
                    <span className="text-[11px] text-muted-foreground/60">-</span>
                  )}
                </div>
              )
            })}
          </div>

          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t pt-3 text-xs text-muted-foreground">
            {types.map((t) => (
              <span key={t.code} className="flex items-center gap-1.5">
                <ShiftChip type={t} code={t.code} />
                {t.name}
                {!t.is_off && ` ${hhmm(t.start_time)}-${hhmm(t.end_time)}`}
              </span>
            ))}
          </div>
        </CardContent>
      </Card>
      <p className="mt-3 text-xs text-muted-foreground">
        ออฟฟิศ 08:30-18:30 ทำงาน 10 ชั่วโมงรวมพัก 5 วันต่อสัปดาห์ หยุด 2 วันต่อสัปดาห์ หัวหน้าแผนกเป็นผู้กำหนดตารางกะของแผนก
      </p>
    </div>
  )
}
