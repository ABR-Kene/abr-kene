import assert from 'node:assert/strict'
import { DEFAULT_LEAVE_CONFIG, computeAnnualLeave, pickRule, rateForYear, requestDays, tenureOf } from '../src/utils/leaveCalculator.ts'

const op = DEFAULT_LEAVE_CONFIG.rules[0]
const senior = DEFAULT_LEAVE_CONFIG.rules[1]
const ok = (b: ReturnType<typeof computeAnnualLeave>) => {
  assert.equal(b.status, 'ok')
  return b as Extract<typeof b, { status: 'ok' }>
}

// 1. Start 2026-01-01, today 2026-11-28, 12 days/year, nothing used: 12*332/365 = 10.91 -> 10.5
{
  const b = ok(computeAnnualLeave({ startDate: '2026-01-01', today: '2026-11-28', rule: senior, approved: [], pendingDays: 0 }))
  assert.equal(b.elapsedDays, 332)
  assert.equal(b.accruedCurrent, 10.5)
  assert.equal(b.totalAccrued, 10.5)
  assert.equal(b.availableDays, 10.5)
  assert.deepEqual(b.tenure, { years: 0, months: 10, days: 28 })
}

// 2. Operation 6 days/year, 0.5 day approved: 6*332/365 = 5.45 -> 5.0, available 4.5; pending 1 limits requests to 3.5
{
  const b = ok(
    computeAnnualLeave({ startDate: '2026-01-01', today: '2026-11-28', rule: op, approved: [{ date: '2026-06-10', days: 0.5 }], pendingDays: 1 }),
  )
  assert.equal(b.accruedCurrent, 5)
  assert.equal(b.usedDays, 0.5)
  assert.equal(b.availableDays, 4.5)
  assert.equal(b.pendingDays, 1)
  assert.equal(b.requestableDays, 3.5)
}

// 3. Cross-year: start 2025-01-01. 2025 earns 6 and carries; 2026 rate becomes 7 (7*332/365 = 6.37 -> 6.0)
{
  assert.equal(rateForYear(op, 1), 6)
  assert.equal(rateForYear(op, 2), 7)
  assert.equal(rateForYear(op, 9), 12) // capped
  const b = ok(computeAnnualLeave({ startDate: '2025-01-01', today: '2026-11-28', rule: op, approved: [], pendingDays: 0 }))
  assert.equal(b.yearIndex, 2)
  assert.equal(b.currentRate, 7)
  assert.equal(b.carryOver, 6)
  assert.equal(b.accruedCurrent, 6)
  assert.equal(b.totalAccrued, 12)
  assert.equal(b.availableDays, 12)
}

// Carry-over cap: 6 unused from 2025 but cap 3 -> 3 forfeited
{
  const b = ok(computeAnnualLeave({ startDate: '2025-01-01', today: '2026-11-28', rule: op, carryCap: 3, approved: [], pendingDays: 0 }))
  assert.equal(b.carryOver, 3)
  assert.equal(b.forfeited, 3)
  assert.equal(b.totalAccrued, 9)
}
// Leave used in the earlier year reduces what is carried
{
  const b = ok(
    computeAnnualLeave({ startDate: '2025-01-01', today: '2026-11-28', rule: op, carryCap: 3, approved: [{ date: '2025-05-01', days: 4 }], pendingDays: 0 }),
  )
  assert.equal(b.forfeited, 0) // 6-4 = 2 <= cap
  assert.equal(b.availableDays, 6 + 6 - 4)
}
// Custom quota overrides the rule; missing data handled
assert.equal(ok(computeAnnualLeave({ startDate: '2026-01-01', today: '2026-11-28', customQuota: 15, rule: op, approved: [], pendingDays: 0 })).accruedCurrent, 13.5)
assert.equal(computeAnnualLeave({ startDate: null, today: '2026-11-28', rule: op, approved: [], pendingDays: 0 }).status, 'missing')
assert.equal(computeAnnualLeave({ startDate: '2027-01-01', today: '2026-11-28', rule: op, approved: [], pendingDays: 0 }).status, 'not_started')
// Day 1 eligibility: usable from the start date (1/365 of 12 = 0.03 -> 0 on day one, 6.0 by day ~183)
assert.equal(ok(computeAnnualLeave({ startDate: '2026-11-28', today: '2026-11-28', rule: senior, approved: [], pendingDays: 0 })).availableDays, 0)

// Rule picking
assert.equal(pickRule(DEFAULT_LEAVE_CONFIG, 5, 'Room Attendant')?.id, 'operation')
assert.equal(pickRule(DEFAULT_LEAVE_CONFIG, 4, 'Floor Supervisor')?.id, 'senior')
assert.equal(pickRule({ ...DEFAULT_LEAVE_CONFIG, rules: [...DEFAULT_LEAVE_CONFIG.rules, { ...senior, id: 'p', positions: ['cashier'] }] }, 5, 'Senior Cashier')?.id, 'p')

// Request days
assert.equal(requestDays('2026-12-08', '2026-12-09', 'full'), 2)
assert.equal(requestDays('2026-12-08', '2026-12-08', 'am'), 0.5)
assert.equal(requestDays('2026-12-08', '2026-12-09', 'pm'), 0)
assert.deepEqual(tenureOf('2024-03-15', '2026-11-21'), { years: 2, months: 8, days: 7 })
console.log('LEAVE CALCULATOR OK')
