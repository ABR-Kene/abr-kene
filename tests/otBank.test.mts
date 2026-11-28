import assert from 'node:assert/strict'
import { earnCredit, hoursBetweenTimes, otBalance, redeemDebit, toWorkDays, validateRedeem } from '../src/utils/otBank.ts'

assert.equal(earnCredit(1), 1.5)
assert.equal(earnCredit(2), 3)
assert.equal(redeemDebit(1.5), -1.5)
assert.equal(redeemDebit(8), -8)
assert.equal(hoursBetweenTimes('17:00', '19:00'), 2)
assert.equal(hoursBetweenTimes('22:00', '01:30'), 3.5)
assert.equal(toWorkDays(4.5), 0.56)

// Earn 2h (3.0) then redeem 1.5h -> 1.5 left
let b = otBalance([
  { entry_type: 'earn', status: 'approved', credited_hours: 3 },
  { entry_type: 'redeem', status: 'approved', credited_hours: -1.5 },
])
assert.equal(b.balance, 1.5)
assert.equal(b.redeemable, 1.5)

// Pending and rejected never count toward the balance; pending redeem is held back
b = otBalance([
  { entry_type: 'earn', status: 'approved', credited_hours: 6 },
  { entry_type: 'redeem', status: 'approved', credited_hours: -1.5 },
  { entry_type: 'earn', status: 'pending', credited_hours: 1.5 },
  { entry_type: 'earn', status: 'rejected', credited_hours: 0.75 },
  { entry_type: 'redeem', status: 'pending', credited_hours: -3 },
])
assert.equal(b.balance, 4.5)
assert.equal(b.pendingEarn, 1.5)
assert.equal(b.pendingRedeem, 3)
assert.equal(b.redeemable, 1.5)
assert.equal(validateRedeem(1.5, b), null)
assert.match(validateRedeem(2, b) ?? '', /ไม่เกิน 1.5/)
assert.ok(validateRedeem(0, b))
// Full day needs 8h
assert.ok(validateRedeem(8, { balance: 4.5, pendingEarn: 0, pendingRedeem: 0, redeemable: 4.5 }))
console.log('OT BANK OK')
