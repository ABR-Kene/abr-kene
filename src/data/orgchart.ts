import type { RoleLevel } from '@/types'

/** One person in the org chart. Maps 1:1 to a `profiles` row (role_level + self-referencing manager_id). */
export interface OrgPerson {
  id: string
  full_name: string
  nickname: string
  position: string
  role_level: RoleLevel
  department: string
  ext: string | null
  email: string | null
  personal_email: string | null
  start_date: string | null
  manager_id: string | null
  avatar_path: string | null
  avatar_thumb_path: string | null
}

export type Line = 'GM' | 'OM' | 'FC'
export const LINES: Line[] = ['GM', 'OM', 'FC']

/** The 10 department cards (IT is folded into Accounting, same as the rest of the app). */
export const ORG_DEPARTMENTS = [
  'Executive',
  'Kitchen',
  'Food & Beverage',
  'Accounting',
  'Housekeeping',
  'Engineer',
  'Front Office',
  'Human Resource',
  'Sales & Marketing',
  'Security',
] as const

export const DEPT_TH: Record<string, string> = {
  Executive: 'ฝ่ายบริหาร',
  'Sales & Marketing': 'ฝ่ายขายและการตลาด',
  'Human Resource': 'ทรัพยากรบุคคล',
  'Front Office': 'ส่วนหน้า',
  Housekeeping: 'แม่บ้าน',
  Engineer: 'ช่างซ่อมบำรุง',
  Security: 'รักษาความปลอดภัย',
  Accounting: 'บัญชีและการเงิน (รวม IT)',
  Kitchen: 'ครัว',
  'Food & Beverage': 'อาหารและเครื่องดื่ม',
}

export const LEVEL_FILTERS = [
  { value: 'all', label: 'All Levels' },
  { value: 'exec', label: 'Executive' },
  { value: 'manager', label: 'Manager' },
  { value: 'supervisor', label: 'Supervisor' },
  { value: 'operation', label: 'Operation' },
] as const
export type LevelFilter = (typeof LEVEL_FILTERS)[number]['value']

export const ROLE_LABEL: Record<number, string> = {
  1: 'Admin / Dev',
  2: 'Owner / Executive',
  3: 'Manager',
  4: 'Assistant / Supervisor',
  5: 'Operation',
}

/** Department a person is shown under (IT staff sit in the Accounting card). */
export const orgDept = (d: string) => (d === 'IT' ? 'Accounting' : d)

export const isOwner = (p: OrgPerson) => /owner|managing director|\bmd\b/i.test(p.position)

/** GM / OM / FC are recognised by job title. */
export function lineOf(p: OrgPerson): Line | null {
  const pos = p.position.toLowerCase()
  if (/general manager|^gm\b/.test(pos)) return 'GM'
  if (/operations? manager|^om\b/.test(pos)) return 'OM'
  if (/financial controller|^fc\b/.test(pos)) return 'FC'
  return null
}

export const levelOf = (p: OrgPerson): Exclude<LevelFilter, 'all'> =>
  p.role_level <= 2 ? 'exec' : p.role_level === 3 ? 'manager' : p.role_level === 4 ? 'supervisor' : 'operation'

export interface DeptNode {
  name: string
  managers: OrgPerson[]
  supervisors: OrgPerson[]
  operation: OrgPerson[]
}

export interface OrgTree {
  /** Owner / Managing Director: there can be more than one. */
  owners: OrgPerson[]
  exec: { line: Line; person: OrgPerson | null }[]
  /** Other level 1-2 people who are neither Owner nor GM/OM/FC (e.g. admin). Not drawn in the chart. */
  others: OrgPerson[]
  depts: DeptNode[]
  byId: Map<string, OrgPerson>
}

export function buildOrg(people: OrgPerson[]): OrgTree {
  const byId = new Map(people.map((p) => [p.id, p]))
  const owners = people.filter(isOwner)
  const exec = LINES.map((line) => ({ line, person: people.find((p) => p.role_level <= 2 && !isOwner(p) && lineOf(p) === line) ?? null }))
  // Only Owner/MD sit solely in the top chart. GM / OM / FC also appear in their own department card (GM and OM: Executive).
  const placed = new Set<string>(owners.map((o) => o.id))
  const others = people.filter((p) => p.role_level <= 2 && !placed.has(p.id))

  const sortP = (a: OrgPerson, b: OrgPerson) => a.role_level - b.role_level || a.full_name.localeCompare(b.full_name, 'th')
  const depts: DeptNode[] = ORG_DEPARTMENTS.map((name) => {
    const inDept = people.filter((p) => !placed.has(p.id) && orgDept(p.department) === name)
    return {
      name,
      // Level-2 staff that sit in Executive without being GM/OM/FC (e.g. an assistant) are shown as managers of that card.
      managers: inDept.filter((p) => p.role_level <= 3).sort(sortP),
      supervisors: inDept.filter((p) => p.role_level === 4).sort(sortP),
      operation: inDept.filter((p) => p.role_level === 5).sort(sortP),
    }
  })
  return { owners, exec, others: others.filter((p) => !depts.some((d) => d.managers.includes(p))), depts, byId }
}

/** Direct manager(s): the explicit manager_id, else the chain Owner/MD → GM → OM & FC → department heads. */
export function reportsTo(p: OrgPerson, tree: OrgTree): OrgPerson[] {
  if (p.manager_id && tree.byId.has(p.manager_id)) return [tree.byId.get(p.manager_id)!]
  if (isOwner(p)) return []
  const gm = tree.exec.find((e) => e.line === 'GM')?.person ?? null
  const ex = tree.exec.find((e) => e.person?.id === p.id)
  if (ex) return ex.line === 'GM' ? tree.owners : gm ? [gm] : tree.owners
  const d = tree.depts.find((x) => x.name === orgDept(p.department))
  if (!d) return []
  if (p.role_level <= 3) {
    // The department head (first manager, e.g. FC for Accounting) reports to the GM; other managers report to the head.
    const head = d.managers[0]
    if (head && head.id !== p.id && head.role_level <= 2) return [head]
    return gm && gm.id !== p.id ? [gm] : tree.owners
  }
  if (p.role_level === 4) {
    const subs = d.managers.filter((m) => m.role_level === 3)
    return [subs[0] ?? d.managers[0]].filter(Boolean)
  }
  const boss = d.supervisors[0] ?? d.managers[0]
  return boss ? [boss] : []
}

export const personMatches = (p: OrgPerson, q: string) => {
  const s = q.trim().toLowerCase()
  if (!s) return false
  return [p.full_name, p.nickname, p.position].some((v) => v.toLowerCase().includes(s))
}

// ---------------------------------------------------------------- sample data (38 people)
let n = 0
const mk = (
  department: string,
  role_level: RoleLevel,
  full_name: string,
  nickname: string,
  position: string,
  managerKey: string | null,
  key: string,
  email: string | null = null,
): OrgPerson => {
  n += 1
  return {
    id: key,
    full_name,
    nickname,
    position,
    role_level,
    department,
    ext: String(2000 + n * 7),
    email,
    personal_email: role_level >= 4 ? `${key.replace(/[^a-z0-9]/g, '')}@example.com` : null,
    start_date: `${2018 + (n % 7)}-${String((n % 12) + 1).padStart(2, '0')}-${String((n % 27) + 1).padStart(2, '0')}`,
    manager_id: managerKey,
    avatar_path: null,
    avatar_thumb_path: null,
  }
}

export const MOCK_PEOPLE: OrgPerson[] = [
  mk('Executive', 2, 'ศิริพงษ์ วัฒนากุล', 'บอส', 'Owner / Managing Director', null, 'owner', 'owner@awayresorts.com'),
  mk('Executive', 2, 'ธนากร วัฒนากุล', 'กร', 'Owner / Managing Director', null, 'owner2', 'owner2@awayresorts.com'),
  mk('Executive', 2, 'วิชัย สุขสันต์', 'ชัย', 'General Manager', null, 'gm', 'gm@awayresorts.com'),
  mk('Executive', 2, 'อรุณี นิลวงศ์', 'อรุ', 'Operations Manager', 'gm', 'om', 'om@awayresorts.com'),
  mk('Accounting', 2, 'ปิยะ กิตติพงษ์', 'ปิ๊ก', 'Financial Controller', 'gm', 'fc', 'fc@awayresorts.com'),

  mk('Executive', 3, 'ลลิตา กมลวัฒน์', 'ลิ', 'Executive Office Manager', 'gm', 'exec-m', 'lalita@awayresorts.com'),
  mk('Executive', 4, 'นภัส ธรรมรักษ์', 'นภ', 'Executive Assistant', 'exec-m', 'exec-s'),
  mk('Executive', 5, 'ชุติมา เพชรดี', 'ชุ', 'Executive Secretary', 'exec-s', 'exec-o1'),

  mk('Sales & Marketing', 3, 'พรทิพย์ รัตนกุล', 'ทิพย์', 'Director of Sales', 'gm', 'sm-m', 'porntip@awayresorts.com'),
  mk('Sales & Marketing', 4, 'ธนวัฒน์ เลิศชัย', 'ธัน', 'Sales Supervisor', 'sm-m', 'sm-s'),
  mk('Sales & Marketing', 5, 'พิมพ์ใจ แสงจันทร์', 'พิม', 'Sales Coordinator', 'sm-s', 'sm-o1'),

  mk('Human Resource', 3, 'สุกัญญา แก้วมณี', 'แก้ว', 'HR Manager', 'gm', 'hr-m', 'sukanya@awayresorts.com'),
  mk('Human Resource', 4, 'นริศรา ทองดี', 'นริ', 'HR Supervisor', 'hr-m', 'hr-s'),
  mk('Human Resource', 5, 'ภัทรา ใจเย็น', 'ภัท', 'HR Officer', 'hr-s', 'hr-o1'),

  mk('Front Office', 3, 'ชนิดา พิพัฒน์', 'ปู', 'Front Office Manager', 'gm', 'fo-m', 'chanida@awayresorts.com'),
  mk('Front Office', 4, 'อภิชาติ มั่นคง', 'ชาติ', 'Front Desk Supervisor', 'fo-m', 'fo-s'),
  mk('Front Office', 5, 'สุภาวดี รุ่งเรือง', 'ภา', 'Receptionist', 'fo-s', 'fo-o1'),
  mk('Front Office', 5, 'ธีรพงษ์ คงดี', 'ธี', 'Receptionist', 'fo-s', 'fo-o2'),

  mk('Housekeeping', 3, 'รัชนี สว่างวงศ์', 'นี', 'Executive Housekeeper', 'gm', 'hk-m', 'ratchanee@awayresorts.com'),
  mk('Housekeeping', 4, 'สมศรี ใจดี', 'ศรี', 'Floor Supervisor', 'hk-m', 'hk-s'),
  mk('Housekeeping', 5, 'ปราณี นามดี', 'ณี', 'Room Attendant', 'hk-s', 'hk-o1'),
  mk('Housekeeping', 5, 'มาลี สุขใจ', 'ลี', 'Room Attendant', 'hk-s', 'hk-o2'),
  mk('Housekeeping', 5, 'จรัส ศรีทอง', 'รัส', 'Public Area Attendant', 'hk-s', 'hk-o3'),

  mk('Engineer', 3, 'ทวีศักดิ์ พูนผล', 'ศักดิ์', 'Chief Engineer', 'gm', 'en-m', 'thaweesak@awayresorts.com'),
  mk('Engineer', 4, 'กฤษณะ ดวงดี', 'กฤษ', 'Technical Supervisor', 'en-m', 'en-s'),
  mk('Engineer', 5, 'สุรชัย บุญมา', 'ชัย', 'Technician', 'en-s', 'en-o1'),

  mk('Security', 3, 'วีระ แสงทอง', 'วี', 'Security Manager', 'gm', 'sec-m', 'weera@awayresorts.com'),
  mk('Security', 4, 'สุชาติ ปานทอง', 'ชาติ', 'Security Supervisor', 'sec-m', 'sec-s'),
  mk('Security', 5, 'อนุชา พึ่งบุญ', 'ชา', 'Security Guard', 'sec-s', 'sec-o1'),

  mk('Accounting', 3, 'สมหญิง ทรัพย์มาก', 'หญิง', 'Purchase Manager & Cost Controller', 'fc', 'ac-m', 'somying@awayresorts.com'),
  mk('IT', 3, 'ธีรเดช ไอทีดี', 'เดช', 'IT Manager (ITM)', 'fc', 'it-m', 'itm@awayresorts.com'),
  mk('Accounting', 4, 'อรวรรณ มีสุข', 'อร', 'Assistant Accountant', 'ac-m', 'ac-s'),
  mk('Accounting', 5, 'กนกพร ชื่นใจ', 'กาญ', 'Accounting Officer', 'ac-s', 'ac-o1'),
  mk('Accounting', 5, 'ศิริพร ทองสุข', 'ศิ', 'Cashier', 'ac-s', 'ac-o2'),

  mk('Kitchen', 3, 'สมชาย ทองคำ', 'ชาย', 'Executive Chef', 'gm', 'kt-m', 'somchai@awayresorts.com'),
  mk('Kitchen', 4, 'ณัฐพล รุ่งเรือง', 'พล', 'Sous Chef', 'kt-m', 'kt-s'),
  mk('Kitchen', 5, 'ปรีชา สายทอง', 'ชา', 'Commis Chef', 'kt-s', 'kt-o1'),

  mk('Food & Beverage', 3, 'ดวงใจ ศรีสวัสดิ์', 'ใจ', 'F&B Manager', 'gm', 'fb-m', 'duangjai@awayresorts.com'),
  mk('Food & Beverage', 4, 'พิชญา อินทร์แก้ว', 'ชญา', 'Restaurant Supervisor', 'fb-m', 'fb-s'),
  mk('Food & Beverage', 5, 'ภูริช วงศ์ดี', 'ริช', 'F&B Waiter', 'fb-s', 'fb-o1'),
]
