import assert from 'node:assert/strict'
import { suggestUsername, accountState, assignableRoles, canEditTarget, canEditUsers, validateDraft } from '../src/utils/userAdmin.ts'

const admin = { role: 1, department: 'IT' }, exec = { role: 2, department: 'Executive' }
const hrMgr = { role: 3, department: 'Human Resource' }, hrStaff = { role: 5, department: 'Human Resource' }, fo = { role: 3, department: 'Front Office' }

assert.ok(canEditUsers(admin)); assert.ok(canEditUsers(hrMgr))
assert.ok(!canEditUsers(exec)); assert.ok(!canEditUsers(hrStaff)); assert.ok(!canEditUsers(fo))
assert.deepEqual(assignableRoles(admin), [1, 2, 3, 4, 5]); assert.deepEqual(assignableRoles(hrMgr), [3, 4, 5]); assert.deepEqual(assignableRoles(exec), [])
assert.ok(canEditTarget(admin, 1)); assert.ok(!canEditTarget(hrMgr, 2)); assert.ok(canEditTarget(hrMgr, 5))

const ok = { first_name_th: 'สุดา', last_name_th: 'ใจงาม', email: 'a@b.co', username: 'suda.k', employee_code: '', department: 'Front Office', role_level: 5, start_date: '2026-12-01' }
assert.equal(validateDraft(ok, [3, 4, 5]), null)
assert.ok(validateDraft({ ...ok, email: 'x' }, [5]))
assert.ok(validateDraft({ ...ok, role_level: 1 }, [3, 4, 5]))
assert.ok(validateDraft({ ...ok, username: 'a b' }, [5]))
assert.ok(validateDraft({ ...ok, username: '' }, [5]))
assert.ok(validateDraft({ ...ok, username: 'Suda' }, [5]))
assert.equal(suggestUsername('Suda.K@x.com'), 'suda.k'); assert.equal(suggestUsername('a@x.com'), null)
assert.equal(accountState({ is_active: false, auth_user_id: 'x' }), 'inactive')
assert.equal(accountState({ is_active: true, auth_user_id: null }), 'pending')
assert.equal(accountState({ is_active: true, auth_user_id: 'x' }), 'active')
console.log('userAdmin tests passed')
