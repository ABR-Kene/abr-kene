import { departmentScope } from '@/types'

// Pure access-control rules for Housekeeping and the Digital Logbook.
// Roles: 1 Admin/Dev, 2 Owner/Executive, 3 Manager, 4 Assistant/Supervisor, 5 Operation.
// NOTE: enforced in the UI only. Supabase RLS is still the open dev policy until real auth is added.

export interface Actor {
  id: string
  role: number
  department: string
}

export type RoomStateCode = 'clean' | 'dirty' | 'inspect' | 'out_of_order'

const isExec = (u: Actor) => u.role <= 2
const inDept = (u: Actor, ...d: string[]) => d.includes(u.department)

/** Which statuses this person may move a room to, from its current status. */
export function allowedRoomStatuses(u: Actor, current: RoomStateCode): RoomStateCode[] {
  const out: RoomStateCode[] = []
  const hk = inDept(u, 'Housekeeping')
  const fo = inDept(u, 'Front Office')
  const lead = u.role <= 4
  if (current === 'out_of_order') {
    // Returning a room to service: Engineer, or any manager and above.
    if (isExec(u) || u.role === 3 || inDept(u, 'Engineer')) out.push('dirty', 'inspect', 'clean')
    return out
  }
  if (isExec(u) || hk || fo) out.push('dirty')
  if (isExec(u) || hk) out.push('inspect')
  // Only a supervisor or above passes the inspection (turns a room Clean).
  if (isExec(u) || (lead && (hk || fo))) out.push('clean')
  if (isExec(u) || (lead && (hk || fo || inDept(u, 'Engineer')))) out.push('out_of_order')
  return out.filter((s) => s !== current)
}

export const canViewLogEntry = (u: Actor, e: { restricted: boolean; department: string }) => {
  if (isExec(u)) return true
  const mine = departmentScope(u.department)
  if (e.restricted) return u.role <= 3 && mine.includes(e.department)
  return mine.includes(e.department)
}

export const canWriteLog = (u: Actor) => isExec(u) || inDept(u, 'Front Office')
export const canMarkRestricted = (u: Actor) => u.role <= 4
export const canResolveLog = (u: Actor) => canWriteLog(u)
/** Handover is acknowledged by the incoming shift: someone other than the author. */
export const canAckHandover = (u: Actor, e: { created_by: string | null }) => canWriteLog(u) && e.created_by !== u.id
export const canDeleteLog = (u: Actor, e: { created_by: string | null; created_at: string }) =>
  u.role <= 3 || (e.created_by === u.id && Date.now() - new Date(e.created_at).getTime() < 30 * 60_000)

export const ACCESS_MATRIX: { action: string; who: string }[] = [
  { action: 'ดูบันทึกทั่วไปของแผนก', who: 'ทุกคนในแผนก Front Office, ผู้บริหาร/Admin ดูได้ทุกแผนก' },
  { action: 'ดูบันทึกจำกัดสิทธิ์ 🔒', who: 'Manager ของแผนก ผู้บริหาร และ Admin เท่านั้น' },
  { action: 'เขียนบันทึก / คำขอแขก', who: 'พนักงาน Front Office ทุกระดับ และผู้บริหาร' },
  { action: 'ติ๊ก 🔒 จำกัดสิทธิ์', who: 'Supervisor ขึ้นไป' },
  { action: 'ปิดงานคำขอแขก', who: 'พนักงาน Front Office ทุกระดับ' },
  { action: 'รับทราบการส่งมอบกะ', who: 'คนที่ไม่ใช่ผู้เขียน (กะถัดไป)' },
  { action: 'ลบบันทึก', who: 'Manager ขึ้นไป หรือเจ้าของบันทึกภายใน 30 นาที' },
]

/** Admin/Dev, or anyone in Human Resource, may edit other people's profiles (incl. department and role). */
export const canManageProfiles = (u: Actor) => u.role === 1 || u.department === 'Human Resource'

/** BEO (Banquet Event Order): Sales & Marketing, Executive and Admin may create / edit; everyone else is read-only. */
export const canEditBeo = (u: Actor) => u.role <= 2 || u.department === 'Sales & Marketing'
