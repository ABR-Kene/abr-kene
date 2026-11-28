import type { LeaveType } from '@/types/db'

export const LEAVE_TYPES: { value: LeaveType; label: string; quota: number }[] = [
  { value: 'annual', label: 'ลาพักร้อน', quota: 10 },
  { value: 'sick', label: 'ลาป่วย', quota: 30 },
  { value: 'personal', label: 'ลากิจ', quota: 3 },
  { value: 'unpaid', label: 'ลาไม่ได้รับค่าจ้าง', quota: 0 },
  { value: 'other', label: 'ลาอื่นๆ', quota: 0 },
]

export const leaveLabel = (t: LeaveType) => LEAVE_TYPES.find((l) => l.value === t)?.label ?? t

export const SHIFTS: Record<string, { label: string; time: string }> = {
  M: { label: 'กะเช้า', time: '07:00-17:00' },
  A: { label: 'กะบ่าย', time: '15:00-01:00' },
  N: { label: 'กะดึก', time: '23:00-09:00' },
  OFF: { label: 'วันหยุด', time: '-' },
}

/** Mock weekly roster (Mon..Sun) until the real shift table / MS SQL feed exists. */
export const MOCK_WEEK_ROSTER = ['M', 'M', 'A', 'A', 'OFF', 'M', 'M']

/** Total late minutes allowed per payroll period (21st-20th) before pay is deducted. */
export const LATE_ALLOWANCE_MINUTES = 30

/** Sick leave running longer than this many consecutive days needs a medical certificate. */
export const SICK_CERT_AFTER_DAYS = 3
