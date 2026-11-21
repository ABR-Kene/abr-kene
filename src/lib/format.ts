const TH = 'th-TH'
const TZ = 'Asia/Bangkok'

export function fmtDate(d: string | Date) {
  const date = typeof d === 'string' ? new Date(d.length === 10 ? `${d}T00:00:00+07:00` : d) : d
  return date.toLocaleDateString(TH, { day: 'numeric', month: 'short', year: '2-digit', timeZone: TZ })
}

export function fmtDateTime(d: string) {
  return new Date(d).toLocaleString(TH, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: TZ,
  })
}

export function fmtTime(d: string | null) {
  if (!d) return '-'
  return new Date(d).toLocaleTimeString(TH, { hour: '2-digit', minute: '2-digit', timeZone: TZ })
}

/** YYYY-MM-DD in Bangkok time. */
export function isoDate(d: Date = new Date()) {
  return d.toLocaleDateString('en-CA', { timeZone: TZ })
}

/** Inclusive calendar-day count between two YYYY-MM-DD strings. */
export function daysBetween(start: string, end: string) {
  const ms = new Date(`${end}T00:00:00Z`).getTime() - new Date(`${start}T00:00:00Z`).getTime()
  return Math.round(ms / 86_400_000) + 1
}

export function hoursBetween(a: string | null, b: string | null) {
  if (!a || !b) return null
  return Math.max(0, (new Date(b).getTime() - new Date(a).getTime()) / 3_600_000)
}

/** DD/MM/YYYY (Bangkok time). */
export function fmtDMY(d: string | Date) {
  const date = typeof d === 'string' ? new Date(d.length === 10 ? `${d}T00:00:00+07:00` : d) : d
  return date.toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: TZ })
}

/** DD/MM/YYYY HH:mm (Bangkok time, 24h). */
export function fmtDMYHM(d: string | Date) {
  const date = typeof d === 'string' ? new Date(d) : d
  const day = fmtDMY(date)
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ })
  return `${day} ${time}`
}

export const fmtMoney = (n: number) => Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
