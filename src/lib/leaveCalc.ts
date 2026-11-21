// Pure helpers for annual leave (pro-rata) and working-hour calculations. No imports besides shifts.

import { daysBetweenISO, parseISO, toISO } from './shifts.ts'

/** Same date next year(s); 29 Feb becomes 28 Feb in non-leap years. */
export function addYears(iso: string, n: number) {
  const { y, m, d } = parseISO(iso)
  const ty = y + n
  const isLeap = (ty % 4 === 0 && ty % 100 !== 0) || ty % 400 === 0
  return toISO(ty, m, m === 2 && d === 29 && !isLeap ? 28 : d)
}

export const eligibleFrom = (startDate: string) => addYears(startDate, 1)

export type AccrualMethod = 'monthly' | 'daily'

export interface AnnualLeaveRow {
  /** Service year index: 1 = first year of work. */
  year: number
  from: string
  to: string
  /** Days earned for this service year (full quota for finished years, accrued so far for the current one). */
  earned: number
  note: string
}

export type AnnualLeaveState =
  | { status: 'missing'; message: string }
  | { status: 'not_yet'; eligibleFrom: string; message: string }
  | {
      status: 'ok'
      eligibleFrom: string
      method: AccrualMethod
      fullYearDays: number
      /** Current service year (starts on an anniversary of the start date). */
      yearIndex: number
      yearStart: string
      yearEnd: string
      /** Days elapsed / total days in the current service year. */
      elapsedDays: number
      yearDays: number
      /** Full months completed in the current service year. */
      monthsDone: number
      /** Earned so far across all service years, before deducting leave taken. */
      accrued: number
      rows: AnnualLeaveRow[]
    }

const floorHalf = (n: number) => Math.floor(n * 2 + 1e-9) / 2

/** Whole months between two ISO dates (a month counts once its day-of-month is reached). */
function monthsBetween(from: string, to: string) {
  const a = parseISO(from)
  const b = parseISO(to)
  let m = (b.y - a.y) * 12 + (b.m - a.m)
  if (b.d < a.d) m -= 1
  return Math.max(0, m)
}

/**
 * Annual leave runs on service years that start on the employee's start-date anniversary.
 * - Nothing can be used until one full year is completed.
 * - Each finished service year earns the full yearly quota (set by HR per person).
 * - The current service year accrues towards the quota:
 *     monthly: one twelfth of the quota per full month worked;
 *     daily:   quota x days elapsed / days in the service year.
 *   Accrued days are rounded down to 0.5 day.
 * - Unused days carry over: balance = accrued (all years) - leave taken (all time).
 */
export function annualLeaveState(
  startDate: string | null,
  fullYearDays: number | null,
  today: string,
  method: AccrualMethod = 'monthly',
): AnnualLeaveState {
  if (!startDate || fullYearDays === null || fullYearDays === undefined) {
    return { status: 'missing', message: 'HR ยังไม่ได้กรอกวันเริ่มงานหรือจำนวนวันลาพักร้อน' }
  }
  const from = eligibleFrom(startDate)
  if (today < from) return { status: 'not_yet', eligibleFrom: from, message: 'ยังทำงานไม่ครบ 1 ปี' }

  let completed = 0
  while (addYears(startDate, completed + 1) <= today) completed++
  const yearStart = addYears(startDate, completed)
  const yearEnd = addYears(startDate, completed + 1)
  const yearDays = daysBetweenISO(yearStart, yearEnd)
  const elapsedDays = daysBetweenISO(yearStart, today)
  const monthsDone = Math.min(12, monthsBetween(yearStart, today))
  const current = floorHalf(method === 'monthly' ? (fullYearDays * monthsDone) / 12 : (fullYearDays * elapsedDays) / yearDays)

  const rows: AnnualLeaveRow[] = []
  for (let i = 0; i < completed; i++) {
    rows.push({
      year: i + 1,
      from: addYears(startDate, i),
      to: addYears(startDate, i + 1),
      earned: fullYearDays,
      note: 'ครบรอบปี ได้สิทธิ์เต็ม',
    })
  }
  rows.push({
    year: completed + 1,
    from: yearStart,
    to: yearEnd,
    earned: current,
    note: method === 'monthly' ? `สะสมรายเดือน ${monthsDone} เดือน` : `สะสมรายวัน ${elapsedDays}/${yearDays} วัน`,
  })
  return {
    status: 'ok',
    eligibleFrom: from,
    method,
    fullYearDays,
    yearIndex: completed + 1,
    yearStart,
    yearEnd,
    elapsedDays,
    yearDays,
    monthsDone,
    accrued: rows.reduce((sum, r) => sum + r.earned, 0),
    rows,
  }
}

/** Hours between two HH:MM(:SS) times; an end earlier than the start means it crosses midnight. */
export function durationHours(start: string, end: string) {
  const toMin = (t: string) => {
    const [h, m] = t.split(':').map(Number)
    return h * 60 + m
  }
  const diff = (((toMin(end) - toMin(start)) % 1440) + 1440) % 1440
  return diff / 60
}

/**
 * Length in calendar days of the unbroken run of sick leave that contains [start, end],
 * counting the new request together with the employee's other sick-leave ranges that
 * overlap or touch it (back-to-back requests count as consecutive).
 */
export function consecutiveSickDays(start: string, end: string, others: { start_date: string; end_date: string }[]) {
  let lo = start
  let hi = end
  let changed = true
  while (changed) {
    changed = false
    for (const o of others) {
      // touches or overlaps the current run (adjacent day counts)
      if (o.start_date <= addDaysISO(hi, 1) && o.end_date >= addDaysISO(lo, -1)) {
        if (o.start_date < lo) {
          lo = o.start_date
          changed = true
        }
        if (o.end_date > hi) {
          hi = o.end_date
          changed = true
        }
      }
    }
  }
  return daysBetweenISO(lo, hi) + 1
}

function addDaysISO(iso: string, n: number) {
  const { y, m, d } = parseISO(iso)
  return toISO(...(() => {
    const t = new Date(Date.UTC(y, m - 1, d + n))
    return [t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate()] as [number, number, number]
  })())
}
