import { departmentScope } from '@/types'
import type { TransferDoc, TransferStatus, TransferStep, TransferType } from '@/types/db'

export const TYPE_META: Record<TransferType, { label: string; badge: string }> = {
  food: { label: 'Food', badge: 'bg-orange-100 text-orange-800 border-orange-200' },
  beverage: { label: 'Beverage', badge: 'bg-sky-100 text-sky-800 border-sky-200' },
  general: { label: 'General', badge: 'bg-slate-100 text-slate-700 border-slate-200' },
  spoilage: { label: 'Spoilage', badge: 'bg-rose-100 text-rose-800 border-rose-200' },
}

export const STATUS_META: Record<TransferStatus, { label: string; badge: string }> = {
  pending_receive: { label: 'รอผู้รับของ (Pending Receive)', badge: 'bg-amber-100 text-amber-800 border-amber-200' },
  pending_approve: { label: 'รออนุมัติ (Pending Approve)', badge: 'bg-blue-100 text-blue-800 border-blue-200' },
  pending_cost: { label: 'รอบัญชีลงต้นทุน (Pending Cost)', badge: 'bg-violet-100 text-violet-800 border-violet-200' },
  completed: { label: 'เสร็จสมบูรณ์ (Completed)', badge: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  rejected: { label: 'ถูกปฏิเสธ (Rejected)', badge: 'bg-red-100 text-red-800 border-red-200' },
}

export const STEP_LABELS = [
  { step: 1, en: 'Prepared By', th: 'ผู้จัดทำ' },
  { step: 2, en: 'Received By', th: 'ผู้รับของ' },
  { step: 3, en: 'Approved', th: 'ผู้อนุมัติ' },
  { step: 4, en: 'Cost', th: 'บัญชีต้นทุน' },
] as const

export interface Actor {
  id: string
  role: number
  department: string
}

const inScope = (u: Actor, dept: string) => departmentScope(dept).includes(u.department)

/** Cost and Amount may be edited only by Accounting / Cost Controller or Admin. */
export const canEditCost = (u: Actor) => u.role === 1 || u.department === 'Accounting'

/** Which step the next action belongs to for the document's current status. */
export const nextStep = (s: TransferStatus) => (s === 'pending_receive' ? 2 : s === 'pending_approve' ? 3 : s === 'pending_cost' ? 4 : null)

/** Whether this person may act (receive / approve / cost / reject) on the document right now. */
export function canActOnStep(u: Actor, d: Pick<TransferDoc, 'status' | 'from_dept' | 'to_dept'>) {
  const step = nextStep(d.status)
  if (step === 2) return u.role <= 2 || inScope(u, d.to_dept)
  if (step === 3) return u.role <= 2 || (u.role === 3 && (inScope(u, d.from_dept) || inScope(u, d.to_dept)))
  if (step === 4) return canEditCost(u)
  return false
}

export const canEditDoc = (u: Actor, d: Pick<TransferDoc, 'status' | 'created_by'>) =>
  (d.status === 'pending_receive' || d.status === 'rejected') && (u.role <= 2 || d.created_by === u.id)

/** Latest "done" record for each of the four steps. */
export function doneSteps(steps: TransferStep[]) {
  const map: Record<number, TransferStep | undefined> = {}
  for (const s of [...steps].sort((a, b) => a.at.localeCompare(b.at))) if (s.action === 'done') map[s.step] = s
  return map
}
