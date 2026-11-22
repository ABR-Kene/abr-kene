export type RoleLevel = 1 | 2 | 3 | 4 | 5

export interface RoleInfo {
  level: RoleLevel
  key: string
  label: string
  description: string
}

export const ROLES: RoleInfo[] = [
  { level: 1, key: 'admin', label: 'Admin / Dev', description: 'จัดการได้ทุกระบบ' },
  { level: 2, key: 'executive', label: 'Owner / Executive', description: 'GM, HM, EAM, OAM, OM, FC - ดูภาพรวมและอนุมัติ' },
  { level: 3, key: 'manager', label: 'Manager', description: 'หัวหน้าแผนก' },
  { level: 4, key: 'supervisor', label: 'Assistant / Supervisor', description: 'ผู้ช่วยหัวหน้า / หัวหน้างาน' },
  { level: 5, key: 'operation', label: 'Operation', description: 'พนักงานทั่วไป' },
]

export const DEPARTMENTS = [
  'Executive',
  'Accounting',
  'IT',
  'Sales & Marketing',
  'Front Office',
  'Housekeeping',
  'Engineer',
  'Kitchen',
  'Food & Beverage',
  'Security',
  'Human Resource',
] as const

export type Department = (typeof DEPARTMENTS)[number]

/** Departments that sit under another department (IT reports into Accounting). */
export const DEPARTMENT_PARENT: Partial<Record<Department, Department>> = { IT: 'Accounting' }

/** The department itself plus everything under it; a manager's scope for approvals and team views. */
export function departmentScope(dept: string): string[] {
  return [dept, ...Object.entries(DEPARTMENT_PARENT).filter(([, parent]) => parent === dept).map(([child]) => child)]
}

export interface User {
  /** profiles.id in Supabase */
  id: string
  name: string
  role: RoleLevel
  department: Department
  /** Storage path of the profile photo thumbnail (private `images` bucket). */
  avatarThumb?: string | null
  position?: string | null
  /** Sign-in email (real Supabase Auth accounts only). */
  email?: string | null
  /** Always true: every session is a real Supabase Auth account. */
  authed?: boolean
}
