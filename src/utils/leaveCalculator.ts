// Annual leave engine (pure functions, no app imports). Day-1 eligibility, tenure-based rate,
// daily accrual within each service year, 0.5-day rounding and optional carry-over cap.

import { addYears } from '../lib/leaveCalc.ts'
import { daysBetweenISO, parseISO, toISO } from '../lib/shifts.ts'

export interface TenureRule {
  id: string
  name: string
  /** Role levels (1 Admin … 5 Operation) this rule covers. */
  roles: number[]
  /** Position keywords (case-insensitive, substring); a match wins over the role match. */
  positions: string[]
  /** Days/year in service year 1. */
  base: number
  /** Extra days/year added for each further service year. */
  step: number
  /** Maximum days/year (0 = no maximum). */
  cap: number
}

export interface LeaveConfig {
  rules: TenureRule[]
  /** Max days carried into a new service year; null = unlimited. */
  carryCap: number | null
}

export const DEFAULT_LEAVE_CONFIG: LeaveConfig = {
  rules: [
    { id: 'operation', name: 'Operation', roles: [5], positions: [], base: 6, step: 1, cap: 12 },
    { id: 'senior', name: 'Supervisor ขึ้นไป', roles: [1, 2, 3, 4], positions: [], base: 12, step: 0, cap: 12 },
  ],
  carryCap: null,
}

export function parseLeaveConfig(raw: string | null | undefined): LeaveConfig {
  try {
    const j = JSON.parse(raw ?? '')
    if (!Array.isArray(j.rules)) return DEFAULT_LEAVE_CONFIG
    const rules: TenureRule[] = j.rules.map((r: Partial<TenureRule>, i: number) => ({
      id: String(r.id ?? `rule${i}`),
      name: String(r.name ?? `กฎ ${i + 1}`),
      roles: Array.isArray(r.roles) ? r.roles.map(Number) : [],
      positions: Array.isArray(r.positions) ? r.positions.map(String) : [],
      base: Number(r.base ?? 0),
      step: Number(r.step ?? 0),
      cap: Number(r.cap ?? 0),
    }))
    const carryCap = j.carryCap === null || j.carryCap === undefined || j.carryCap === '' ? null : Number(j.carryCap)
    return { rules, carryCap: carryCap !== null && Number.isFinite(carryCap) ? carryCap : null }
  } catch {
    return DEFAULT_LEAVE_CONFIG
  }
}

export function pickRule(cfg: LeaveConfig, role: number, position: string | null | undefined): TenureRule | null {
  const pos = (position ?? '').toLowerCase()
  const byPos = pos ? cfg.rules.find((r) => r.positions.some((k) => k.trim() && pos.includes(k.trim().toLowerCase()))) : undefined
  return byPos ?? cfg.rules.find((r) => r.roles.includes(role)) ?? null
}

/** Days/year for a service year (1 = first). */
export function rateForYear(rule: TenureRule, yearIndex: number): number {
  const raw = rule.base + rule.step * (yearIndex - 1)
  return rule.cap > 0 ? Math.min(rule.cap, raw) : raw
}

export const floorHalf = (n: number) => Math.floor(n * 2 + 1e-9) / 2

export interface UsageEntry {
  /** Leave start date (YYYY-MM-DD). */
  date: string
  days: number
}

export interface YearRow {
  year: number
  from: string
  to: string
  rate: number
  /** Days earned in this service year (full rate for finished years, accrued so far for the current one). */
  earned: number
}

export type AnnualBalance =
  | { status: 'missing'; message: string }
  | { status: 'not_started'; startDate: string; message: string }
  | {
      status: 'ok'
      source: string
      startDate: string
      yearIndex: number
      yearStart: string
      yearEnd: string
      elapsedDays: number
      yearDays: number
      currentRate: number
      /** Whole-day tenure for display. */
      tenure: { years: number; months: number; days: number }
      carryOver: number
      forfeited: number
      accruedCurrent: number
      totalAccrued: number
      usedDays: number
      pendingDays: number
      availableDays: number
      /** What can still be requested: available − pending. */
      requestableDays: number
      rows: YearRow[]
    }

export function tenureOf(startDate: string, today: string) {
  let years = 0
  while (addYears(startDate, years + 1) <= today) years++
  const a = parseISO(addYears(startDate, years))
  const b = parseISO(today)
  let months = (b.y - a.y) * 12 + (b.m - a.m)
  if (b.d < a.d) months--
  months = Math.max(0, months)
  const mark = new Date(Date.UTC(a.y, a.m - 1 + months, a.d))
  const markIso = toISO(mark.getUTCFullYear(), mark.getUTCMonth() + 1, mark.getUTCDate())
  return { years, months, days: daysBetweenISO(markIso, today) + 1 }
}

export interface AnnualInput {
  startDate: string | null
  today: string
  /** Per-person days/year (profiles.custom_annual_quota); overrides the tenure rule when set. */
  customQuota?: number | null
  rule?: TenureRule | null
  carryCap?: number | null
  /** Approved annual leave only. */
  approved: UsageEntry[]
  pendingDays: number
}

export function computeAnnualLeave(i: AnnualInput): AnnualBalance {
  const { startDate, today } = i
  const hasCustom = i.customQuota !== null && i.customQuota !== undefined
  if (!startDate) return { status: 'missing', message: 'HR ยังไม่ได้กรอกวันเริ่มงาน' }
  if (!hasCustom && !i.rule) return { status: 'missing', message: 'ยังไม่มีกฎสิทธิ์ลาพักร้อนสำหรับระดับ/ตำแหน่งนี้ กรุณาแจ้ง HR' }
  if (today < startDate) return { status: 'not_started', startDate, message: 'ยังไม่ถึงวันเริ่มงาน' }

  const rateOf = (yearIndex: number) => (hasCustom ? Number(i.customQuota) : rateForYear(i.rule!, yearIndex))
  const usedIn = (from: string, to: string) => i.approved.filter((u) => u.date >= from && u.date < to).reduce((s, u) => s + u.days, 0)

  let completed = 0
  while (addYears(startDate, completed + 1) <= today) completed++

  const rows: YearRow[] = []
  let bal = 0
  let forfeited = 0
  let priorEarned = 0
  for (let k = 0; k < completed; k++) {
    const from = addYears(startDate, k)
    const to = addYears(startDate, k + 1)
    const rate = rateOf(k + 1)
    rows.push({ year: k + 1, from, to, rate, earned: rate })
    priorEarned += rate
    bal += rate - usedIn(from, to)
    if (i.carryCap !== null && i.carryCap !== undefined && bal > i.carryCap) {
      forfeited += bal - i.carryCap
      bal = i.carryCap
    }
  }

  const yearStart = addYears(startDate, completed)
  const yearEnd = addYears(startDate, completed + 1)
  const yearDays = daysBetweenISO(yearStart, yearEnd)
  const elapsedDays = Math.min(yearDays, daysBetweenISO(yearStart, today) + 1)
  const currentRate = rateOf(completed + 1)
  const accruedCurrent = floorHalf((currentRate * elapsedDays) / yearDays)
  rows.push({ year: completed + 1, from: yearStart, to: yearEnd, rate: currentRate, earned: accruedCurrent })

  const carryOver = priorEarned - forfeited
  const totalAccrued = carryOver + accruedCurrent
  const usedDays = i.approved.reduce((s, u) => s + u.days, 0)
  const availableDays = Math.max(0, totalAccrued - usedDays)
  return {
    status: 'ok',
    source: hasCustom ? 'เรตเฉพาะบุคคล' : i.rule!.name,
    startDate,
    yearIndex: completed + 1,
    yearStart,
    yearEnd,
    elapsedDays,
    yearDays,
    currentRate,
    tenure: tenureOf(startDate, today),
    carryOver,
    forfeited,
    accruedCurrent,
    totalAccrued,
    usedDays,
    pendingDays: i.pendingDays,
    availableDays,
    requestableDays: Math.max(0, availableDays - i.pendingDays),
    rows,
  }
}

export type DayPart = 'full' | 'am' | 'pm'
export const DAY_PART_LABEL: Record<DayPart, string> = {
  full: 'เต็มวัน (1.0 วัน)',
  am: 'ครึ่งวันเช้า (0.5 วัน)',
  pm: 'ครึ่งวันบ่าย (0.5 วัน)',
}

/** Days requested: half-day only for a single date; otherwise calendar days inclusive (.0). */
export function requestDays(start: string, end: string, part: DayPart): number {
  if (end < start) return 0
  if (part !== 'full') return start === end ? 0.5 : 0
  return daysBetweenISO(start, end) + 1
}

export function tenureText(t: { years: number; months: number; days: number }): string {
  return [t.years ? `${t.years} ปี` : '', t.months ? `${t.months} เดือน` : '', `${t.days} วัน`].filter(Boolean).join(' ')
}
