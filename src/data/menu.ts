import {
  BellRing,
  BedDouble,
  BookOpenText,
  CalendarClock,
  CalendarOff,
  Palmtree,
  UserRound,
  FolderOpen,
  LayoutDashboard,
  Megaphone,
  Network,
  Users as UsersIcon,
  GraduationCap,
  PiggyBank,
  ArrowLeftRight,
  CalendarRange,
  ShieldCheck,
  UtensilsCrossed,
  Wrench,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import type { Department, User } from '@/types'

export interface MenuItem {
  key: string
  label: string
  path: string
  icon: LucideIcon
  group: 'HR' | 'Departments' | 'Communication' | 'System'
  /** Highest level number allowed (e.g. 3 = Admin, Executive, Manager). Omit = everyone. */
  maxRole?: number
  /** If set, non-privileged users (role >= 3) only see it when in one of these departments. */
  departments?: Department[]
  /** Only these exact role levels (overrides maxRole). */
  onlyRoles?: number[]
}

export const MENU: MenuItem[] = [
  { key: 'dashboard', label: 'แดชบอร์ดของฉัน', path: '/dashboard', icon: LayoutDashboard, group: 'HR' },
  { key: 'profile', label: 'โปรไฟล์ของฉัน', path: '/profile', icon: UserRound, group: 'HR' },
  { key: 'org', label: 'ผังองค์กร', path: '/org-chart', icon: Network, group: 'HR' },
  { key: 'sop', label: 'SOP Video Learning', path: '/sop', icon: GraduationCap, group: 'HR' },
  { key: 'leave', label: 'การลางาน', path: '/leave', icon: CalendarOff, group: 'HR' },
  { key: 'otbank', label: 'OT Bank', path: '/ot-bank', icon: PiggyBank, group: 'HR' },
  { key: 'attendance', label: 'ลงเวลาเข้า-ออกงาน', path: '/attendance', icon: CalendarClock, group: 'HR' },
  {
    key: 'hr-leave',
    label: 'สิทธิ์ลาพักร้อน (HR)',
    path: '/hr/annual-leave',
    icon: Palmtree,
    group: 'HR',
    departments: ['Human Resource'],
  },

  { key: 'engineering', label: 'แจ้งซ่อม (Work Order)', path: '/engineering', icon: Wrench, group: 'Departments' },
  {
    key: 'housekeeping',
    label: 'Housekeeping',
    path: '/housekeeping',
    icon: BedDouble,
    group: 'Departments',
    departments: ['Housekeeping', 'Front Office', 'Executive'],
  },
  {
    key: 'frontoffice',
    label: 'Digital Logbook',
    path: '/front-office',
    icon: BookOpenText,
    group: 'Departments',
    departments: ['Front Office', 'Executive'],
  },
  {
    key: 'fnb',
    label: 'เบิกวัตถุดิบ (F&B)',
    path: '/fnb',
    icon: UtensilsCrossed,
    group: 'Departments',
    departments: ['Food & Beverage', 'Kitchen', 'Executive'],
  },

  { key: 'beo', label: 'BEO (Sales & Marketing)', path: '/beo', icon: CalendarRange, group: 'Departments' },
  { key: 'transfers', label: 'Internal Transfer & Spoil', path: '/transfers', icon: ArrowLeftRight, group: 'Departments' },

  { key: 'notice', label: 'E-Notice Board', path: '/notice', icon: Megaphone, group: 'Communication' },
  { key: 'documents', label: 'Document Center', path: '/documents', icon: FolderOpen, group: 'Communication' },

  { key: 'approvals', label: 'การอนุมัติ', path: '/approvals', icon: BellRing, group: 'System', maxRole: 3 },
  { key: 'users', label: 'จัดการผู้ใช้', path: '/admin/users', icon: UsersIcon, group: 'System', maxRole: 3, departments: ['Human Resource'] },
  { key: 'admin', label: 'ตั้งค่าระบบ / สิทธิ์', path: '/admin', icon: ShieldCheck, group: 'System', onlyRoles: [1] },
]

/** Role 1-2 see every module; others see modules for their department. */
export function getMenuForUser(user: User): MenuItem[] {
  const privileged = user.role <= 2
  return MENU.filter((item) => {
    if (item.onlyRoles) return item.onlyRoles.includes(user.role)
    if (item.maxRole !== undefined && user.role > item.maxRole) return false
    if (item.departments && !privileged && !item.departments.includes(user.department)) return false
    return true
  })
}

export const GROUP_LABELS: Record<MenuItem['group'], string> = {
  HR: 'งานบุคคล',
  Departments: 'แผนกปฏิบัติการ',
  Communication: 'สื่อสารภายใน',
  System: 'ระบบ',
}
