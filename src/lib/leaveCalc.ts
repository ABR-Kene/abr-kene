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

export type AnnualLeaveState =
  | { status: 'missing'; message: string }
  | { status: 'not_yet'; eligibleFrom: string; message: string }
  | { status: 'ok'; eligibleFrom: string; fullYearDays: number; fraction: number; accrued: number; usable: number }

const floorHalf = (n: number) => Math.floor(n * 2 + 1e-9) / 2

/**
 * HR sets the full-year entitlement per person. Leave can only be used after one full
 * year of service. From then on the usable amount is pro-rated to today:
 *   full-year days x (days elapsed in the calendar year, counted from 1 Jan or the
 *   eligibility date if later) / days in that year, rounded down to 0.5 day.
 */
export function annualLeaveState(startDate: string | null, fullYearDays: number | null, today: string): AnnualLeaveState {
  if (!startDate || fullYearDays === null || fullYearDays === undefined) {
    return { status: 'missing', message: 'HR ยังไม่ได้กรอกวันเริ่มงานหรือจำนวนวันลาพักร้อน' }
  }
  const from = eligibleFrom(startDate)
  if (today < from) {
    return { status: 'not_yet', eligibleFrom: from, message: 'ยังทำงานไม่ครบ 1 ปี' }
  }
  const { y } = parseISO(today)
  const yearStart = toISO(y, 1, 1)
  const yearEnd = toISO(y, 12, 31)
  const countFrom = from > yearStart ? from : yearStart
  const daysInYear = daysBetweenISO(yearStart, yearEnd) + 1
  const elapsed = daysBetweenISO(countFrom, today) + 1
  const fraction = Math.min(1, Math.max(0, elapsed / daysInYear))
  const accrued = fullYearDays * fraction
  return { status: 'ok', eligibleFrom: from, fullYearDays, fraction, accrued, usable: floorHalf(accrued) }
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
