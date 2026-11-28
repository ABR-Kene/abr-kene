import { DEPARTMENTS, departmentScope } from '@/types'
import type { Actor } from '@/lib/access'

export interface QuizQuestion {
  q: string
  options: string[]
  answer: number
}

export interface SopCourse {
  id: string
  code: string
  title: string
  rev: string
  video_url: string
  pdf_document_id: string | null
  departments: string[]
  mandatory: boolean
  key_steps: string[]
  quiz: QuizQuestion[]
  created_at: string
}

export interface SopSignoff {
  id: string
  course_id: string
  employee_id: string
  sop_code: string
  sop_version: string
  signed_at: string
  method: 'self' | 'manual'
  signed_by: string | null
}

export type SopStatus = 'none' | 'ok' | 'redo'

export const ALL = 'ALL'
export const ALL_LABEL = 'All Staff'
export const DEPT_LABEL: Record<string, string> = {
  ALL: 'All Staff',
  Engineer: 'Engineering',
  'Food & Beverage': 'F&B',
}
export const deptLabel = (d: string) => DEPT_LABEL[d] ?? d
export const SOP_DEPARTMENTS = [ALL, ...DEPARTMENTS] as string[]

/** New hires must pass every mandatory SOP within this many days of their start date. */
export const ONBOARDING_DAYS = 90

/** "Rev. 2.0" -> 2 (major number used for version comparison). */
export function revMajor(rev: string): number {
  const m = rev.match(/(\d+)(?:\.(\d+))?/)
  return m ? Number(m[1]) + (m[2] ? Number(m[2]) / 1000 : 0) : 0
}

/** Rev. 1.0 -> Rev. 2.0 */
export function bumpRev(rev: string): string {
  const m = rev.match(/(\d+)/)
  const next = m ? Number(m[1]) + 1 : 2
  return `Rev. ${next}.0`
}

export const appliesTo = (c: SopCourse, department: string) =>
  c.departments.includes(ALL) || departmentScope(department).some((d) => c.departments.includes(d)) || c.departments.includes(department)

/** Latest sign-off wins; an older Rev. than the course counts as "redo". */
export function statusFor(c: SopCourse, signoffs: SopSignoff[]): { status: SopStatus; last: SopSignoff | null } {
  const mine = signoffs.filter((s) => s.course_id === c.id).sort((a, b) => b.signed_at.localeCompare(a.signed_at))
  if (mine.length === 0) return { status: 'none', last: null }
  const passed = mine.find((s) => revMajor(s.sop_version) >= revMajor(c.rev))
  if (passed) return { status: 'ok', last: passed }
  return { status: 'redo', last: mine[0] }
}

/** Compliance report: Admin, Executive, anyone in HR, and Managers (own department only). */
export const canViewSopReport = (u: Actor) => u.role <= 3 || u.department === 'Human Resource'
/** Departments whose compliance this person can see, or null for all. */
export const reportScope = (u: Actor): string[] | null =>
  u.role <= 2 || u.department === 'Human Resource' ? null : departmentScope(u.department)

/** Add SOP: Admin, Executive, HR, or a Manager. A manager only handles SOPs aimed at their own department(s). */
export const canCreateSop = (u: Actor) => u.role <= 3 || u.department === 'Human Resource'
export function canEditSop(u: Actor, c: Pick<SopCourse, 'departments'>): boolean {
  if (u.role <= 2 || u.department === 'Human Resource') return true
  if (u.role !== 3) return false
  const mine = departmentScope(u.department)
  return c.departments.length > 0 && c.departments.every((d) => mine.includes(d))
}
export const canCheckIn = (u: Actor, employeeDept: string): boolean => {
  if (u.role <= 2 || u.department === 'Human Resource') return true
  return u.role <= 4 && departmentScope(u.department).includes(employeeDept)
}

/** Onboarding deadline = start date + 90 days (YYYY-MM-DD), or null when the start date is unknown. */
export function onboardingDue(start: string | null): string | null {
  if (!start) return null
  const d = new Date(`${start}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + ONBOARDING_DAYS)
  return d.toISOString().slice(0, 10)
}
export function daysUntil(iso: string, today: string): number {
  return Math.round((new Date(`${iso}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86_400_000)
}
