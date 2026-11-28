// OT Bank / Time Off in Lieu: earn 1.5x hours, redeem real hours. Pure functions.

export const EARN_MULTIPLIER = 1.5
export const HOURS_PER_DAY = 8

export type OtType = 'earn' | 'redeem'
export type OtStatus = 'pending' | 'approved' | 'rejected' | 'cancelled'

export interface OtEntry {
  entry_type: OtType
  status: OtStatus
  /** Signed net hours: + for earn (real x 1.5), - for redeem. */
  credited_hours: number
}

const r2 = (n: number) => Math.round(n * 100) / 100

/** Hours between HH:MM times; an end earlier than the start crosses midnight. 0 when equal. */
export function hoursBetweenTimes(start: string, end: string): number {
  const toMin = (t: string) => {
    const [h, m] = t.split(':').map(Number)
    return h * 60 + m
  }
  if (!start || !end) return 0
  const diff = (((toMin(end) - toMin(start)) % 1440) + 1440) % 1440
  return r2(diff / 60)
}

export const earnCredit = (realHours: number) => r2(realHours * EARN_MULTIPLIER)
export const redeemDebit = (realHours: number) => -r2(realHours)
export const toWorkDays = (hours: number) => r2(hours / HOURS_PER_DAY)

export interface OtBalance {
  /** Sum of credited_hours of approved entries. */
  balance: number
  pendingEarn: number
  pendingRedeem: number
  /** Hours that can still be requested for redeem: balance - pending redeems. */
  redeemable: number
}

export function otBalance(entries: OtEntry[]): OtBalance {
  let balance = 0
  let pendingEarn = 0
  let pendingRedeem = 0
  for (const e of entries) {
    const h = Number(e.credited_hours)
    if (e.status === 'approved') balance += h
    else if (e.status === 'pending') {
      if (e.entry_type === 'earn') pendingEarn += h
      else pendingRedeem += -h
    }
  }
  return { balance: r2(balance), pendingEarn: r2(pendingEarn), pendingRedeem: r2(pendingRedeem), redeemable: Math.max(0, r2(balance - pendingRedeem)) }
}

/** Returns an error message, or null when a redeem of `hours` is allowed. */
export function validateRedeem(hours: number, b: OtBalance): string | null {
  if (!(hours > 0)) return 'กรุณาระบุเวลาที่ต้องการใช้'
  if (hours > b.redeemable) return `ขอใช้ได้ไม่เกิน ${b.redeemable} ชม. (คงเหลือ ${b.balance} หักรออนุมัติ ${b.pendingRedeem})`
  return null
}
