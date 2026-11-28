// Pure rules for the User Management page. Relative-free so it runs under node --experimental-strip-types.

export interface Manager {
  role: number
  department: string
}

/** Admin/Dev, or an HR manager, may edit users. Executives (role 2) may view only. */
export const canEditUsers = (u: Manager) => u.role === 1 || (u.role <= 3 && u.department === 'Human Resource')

/** Roles the actor may hand out. Only Admin can create Admin/Executive. */
export const assignableRoles = (u: Manager): number[] => (u.role === 1 ? [1, 2, 3, 4, 5] : canEditUsers(u) ? [3, 4, 5] : [])

/** May the actor edit this particular person? Admin/Exec accounts are Admin-only. */
export const canEditTarget = (u: Manager, targetRole: number) => canEditUsers(u) && (targetRole > 2 || u.role === 1)

export interface UserDraft {
  first_name_th: string
  last_name_th: string
  email: string
  username: string
  employee_code: string
  department: string
  role_level: number
  start_date: string
}

export const USERNAME = /^[a-z0-9._-]{3,30}$/

/** Suggest a username from an email address (the part before @), or null if nothing usable. */
export function suggestUsername(email: string): string | null {
  const u = email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '')
  return USERNAME.test(u) ? u : null
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Returns a Thai error message, or null when the draft is valid. */
export function validateDraft(d: UserDraft, roles: number[]): string | null {
  if (!d.first_name_th.trim() || !d.last_name_th.trim()) return 'กรอกชื่อและนามสกุล (ไทย)'
  if (!EMAIL.test(d.email.trim())) return 'อีเมลไม่ถูกต้อง'
  if (!USERNAME.test(d.username.trim())) return 'Username ต้องเป็น a-z 0-9 . _ - ยาว 3–30 ตัว (ตัวพิมพ์เล็ก)'
  if (!d.department) return 'เลือกแผนก'
  if (!roles.includes(d.role_level)) return 'คุณไม่มีสิทธิ์กำหนด Role นี้'
  if (d.start_date && !/^\d{4}-\d{2}-\d{2}$/.test(d.start_date)) return 'วันเริ่มงานไม่ถูกต้อง'
  return null
}

export type AccountState = 'active' | 'invited' | 'pending' | 'inactive'

/** inactive = disabled; pending = no login yet and not invited; invited = has auth link but never confirmed is not knowable client-side, so treat linked = active. */
export function accountState(p: { is_active: boolean; auth_user_id: string | null }): AccountState {
  if (!p.is_active) return 'inactive'
  return p.auth_user_id ? 'active' : 'pending'
}
