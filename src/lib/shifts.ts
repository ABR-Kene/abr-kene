// Pure date/period helpers for shift scheduling. No imports so it can be unit-tested in Node.

export const MONTHS_TH = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.']
export const WEEKDAYS_TH = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.']

/** Shifts must be submitted this many days before the next period starts. */
export const SUBMIT_DAYS_AHEAD = 7
/** Period runs from the 21st of one month to the 20th of the next. */
export const PERIOD_START_DAY = 21
export const PERIOD_END_DAY = 20

const pad = (n: number) => String(n).padStart(2, '0')

export function parseISO(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  return { y, m, d }
}

export function toISO(y: number, m: number, d: number) {
  return `${y}-${pad(m)}-${pad(d)}`
}

export function addDays(iso: string, n: number) {
  const { y, m, d } = parseISO(iso)
  const dt = new Date(Date.UTC(y, m - 1, d) + n * 86_400_000)
  return toISO(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
}

/** 0 = Sunday ... 6 = Saturday */
export function weekdayOf(iso: string) {
  const { y, m, d } = parseISO(iso)
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay()
}

export function daysBetweenISO(a: string, b: string) {
  const pa = parseISO(a)
  const pb = parseISO(b)
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86_400_000)
}

function lastDayOfMonth(y: number, m: number) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

export function fmtShort(iso: string) {
  const { m, d } = parseISO(iso)
  return `${d} ${MONTHS_TH[m - 1]}`
}

export function fmtShortYear(iso: string) {
  const { y } = parseISO(iso)
  return `${fmtShort(iso)} ${y + 543}`
}

export interface Period {
  start: string
  end: string
  days: string[]
  label: string
  /** Salary is paid on the last day of the month the period ends in (30/31, 28/29 in Feb). */
  payDate: string
  /** Last day to submit this period's schedule. */
  deadline: string
}

export function periodFor(iso: string): Period {
  const { y, m, d } = parseISO(iso)
  let sy = y
  let sm = m
  if (d < PERIOD_START_DAY) {
    sm = m - 1
    if (sm === 0) {
      sm = 12
      sy = y - 1
    }
  }
  let ey = sy
  let em = sm + 1
  if (em === 13) {
    em = 1
    ey = sy + 1
  }
  const start = toISO(sy, sm, PERIOD_START_DAY)
  const end = toISO(ey, em, PERIOD_END_DAY)
  const days: string[] = []
  for (let cur = start; cur <= end; cur = addDays(cur, 1)) days.push(cur)
  return {
    start,
    end,
    days,
    label: `${PERIOD_START_DAY} ${MONTHS_TH[sm - 1]} - ${PERIOD_END_DAY} ${MONTHS_TH[em - 1]} ${ey + 543}`,
    payDate: toISO(ey, em, lastDayOfMonth(ey, em)),
    deadline: addDays(start, -SUBMIT_DAYS_AHEAD),
  }
}

export const nextPeriod = (p: Period) => periodFor(addDays(p.end, 1))
export const prevPeriod = (p: Period) => periodFor(addDays(p.start, -1))

/** Default pattern: office hours Mon-Fri, off Sat-Sun (5 working days, 2 days off per week). */
export function defaultCodeFor(iso: string) {
  const wd = weekdayOf(iso)
  return wd === 0 || wd === 6 ? 'OFF' : 'OFFICE'
}

/** Monday of the week containing `iso`. */
export function weekStart(iso: string) {
  return addDays(iso, -((weekdayOf(iso) + 6) % 7))
}

/**
 * Each full Mon-Sun week inside the period should have exactly 2 days off.
 * Returns human-readable warnings (Thai) for weeks that are fully assigned but don't.
 */
export function offDayWarnings(period: Period, codes: Record<string, string>, isOff: (code: string) => boolean) {
  const weeks = new Map<string, string[]>()
  for (const day of period.days) {
    const key = weekStart(day)
    weeks.set(key, [...(weeks.get(key) ?? []), day])
  }
  const warnings: string[] = []
  for (const [key, days] of weeks) {
    if (days.length < 7) continue
    if (!days.every((d) => codes[d])) continue
    const off = days.filter((d) => isOff(codes[d])).length
    if (off !== 2) warnings.push(`สัปดาห์เริ่ม ${fmtShort(key)} หยุด ${off} วัน (ควรหยุด 2 วัน)`)
  }
  return warnings
}

/** Whole days remaining until `iso` from `today` (negative = overdue). */
export const daysUntil = (iso: string, today: string) => daysBetweenISO(today, iso)
