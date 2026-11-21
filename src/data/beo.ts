export type BeoStatus = 'draft' | 'confirmed' | 'cancelled'

export const BEO_STATUS: Record<BeoStatus, { label: string; badge: string }> = {
  draft: { label: 'ร่าง (Draft)', badge: 'bg-amber-100 text-amber-800 border-amber-200' },
  confirmed: { label: 'ยืนยันแล้ว (Confirmed)', badge: 'bg-emerald-100 text-emerald-800 border-emerald-200' },
  cancelled: { label: 'ยกเลิก (Cancelled)', badge: 'bg-red-100 text-red-800 border-red-200' },
}

export const BOOKING_TYPES = ['Full Day Meeting', 'Half Day Meeting', 'Seminar', 'Wedding', 'Banquet / Dinner', 'Cocktail', 'Other']

/** Departments that receive the BEO (OTHER DEPARTMENTS CC checkboxes). */
export const CC_DEPTS = [
  'GM', 'F&B', 'Kitchen', 'Steward', 'Banquet Ops', 'AV', 'Engineering', 'Chief Accountant',
  'Income Auditor', 'Housekeeping', 'Florist', 'Front Office', 'Security', 'Concierge', 'Cost Control', 'Sales & Events',
]

export interface Bilingual { th: string; en: string }
export interface ScheduleRow { time: string; venue: string; function: string; setup: string; gtd: number | ''; exp: number | ''; set: number | '' }
export interface BreakRow { item: string; amount: number | '' }
export interface RoomType { type: string; qty: number | '' }
export interface RoomingRow { room_type: string; guest1: string; guest2: string }

export interface BeoData {
  schedule: ScheduleRow[]
  am: { time: string; items: Bilingual[]; note: string }
  lunch: { time: string; starter: Bilingual; soup: Bilingual; main: Bilingual; dessert: Bilingual }
  pm: { time: string; items: Bilingual[]; note: string }
  beverage: Bilingual[]
  setup: string[]
  av: string[]
  signage: string[]
  housekeeping: string[]
  florist: string[]
  sec: string[]
  front_office: { checkin: string; checkout: string; room_types: RoomType[]; total_rooms: number | ''; total_expenses: string; note: string }
  rooming: RoomingRow[]
  tax_invoice: { company_th: string; address: string; tax_id: string; branch: string }
  breakdown: BreakRow[]
  special: string
  billing: { master_account: string; rate: number | ''; authorized: string; deposit: string }
  cc: string[]
  issued: { name: string; position: string; date: string }
}

export interface BeoDoc {
  id: string
  beo_no: string
  event_date: string
  status: BeoStatus
  account: string
  contact: string | null
  address: string | null
  branch: string | null
  tax_id: string | null
  phone: string | null
  on_site_contact: string | null
  post_as: string | null
  booking_type: string | null
  events_sales: string | null
  sales_owner: string | null
  venue: string | null
  gtd_pax: number
  data: Partial<BeoData>
  setup_photo_path: string | null
  setup_photo_thumb: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

const bi = (): Bilingual => ({ th: '', en: '' })

export const emptyBeoData = (): BeoData => ({
  schedule: [{ time: '', venue: '', function: '', setup: '', gtd: '', exp: '', set: '' }],
  am: { time: '', items: [bi(), bi(), bi()], note: 'Coffee & Tea / น้ำดื่ม' },
  lunch: { time: '', starter: bi(), soup: bi(), main: bi(), dessert: bi() },
  pm: { time: '', items: [bi(), bi(), bi()], note: 'Coffee & Tea / น้ำดื่ม' },
  beverage: [bi()],
  setup: [''], av: [''], signage: [''], housekeeping: [''], florist: [''], sec: [''],
  front_office: { checkin: '', checkout: '', room_types: [{ type: '', qty: '' }], total_rooms: '', total_expenses: '', note: '' },
  rooming: [{ room_type: '', guest1: '', guest2: '' }],
  tax_invoice: { company_th: '', address: '', tax_id: '', branch: '' },
  breakdown: [{ item: 'AM Coffee Break', amount: '' }, { item: 'Lunch', amount: '' }, { item: 'PM Coffee Break', amount: '' }],
  special: '',
  billing: { master_account: '', rate: '', authorized: '', deposit: '' },
  cc: [],
  issued: { name: '', position: '', date: '' },
})

/** Merge stored (possibly partial) data over the empty template so the UI never meets undefined. */
export function normalizeBeoData(d: Partial<BeoData> | null | undefined): BeoData {
  const base = emptyBeoData()
  const src = (d ?? {}) as Record<string, unknown>
  const out: Record<string, unknown> = { ...base }
  for (const k of Object.keys(base) as (keyof BeoData)[]) {
    const v = src[k]
    if (v === undefined || v === null) continue
    const b = base[k]
    out[k] = Array.isArray(b) ? (Array.isArray(v) && v.length ? v : b) : typeof b === 'object' ? { ...(b as object), ...(v as object) } : v
  }
  return out as unknown as BeoData
}

export const num = (v: number | '' | string | null | undefined) => (v === '' || v == null || !Number.isFinite(Number(v)) ? 0 : Number(v))
export const breakdownTotal = (d: BeoData) => d.breakdown.reduce((s, r) => s + num(r.amount), 0)
export const totalCharge = (d: BeoData, pax: number) => num(d.billing.rate) * num(pax)
export const roomsTotal = (d: BeoData) => d.front_office.room_types.reduce((s, r) => s + num(r.qty), 0)

export const addDays = (iso: string, n: number) => {
  const d = new Date(iso + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Data for the "next day" copy: keeps client, rooming, signage and billing; menus are cleared to be re-entered. */
export function duplicateData(src: BeoData): BeoData {
  const e = emptyBeoData()
  return {
    ...src,
    am: { ...src.am, items: e.am.items },
    lunch: { time: src.lunch.time, starter: bi(), soup: bi(), main: bi(), dessert: bi() },
    pm: { ...src.pm, items: e.pm.items },
    beverage: src.beverage,
    issued: { ...src.issued, date: new Date().toISOString().slice(0, 10) },
  }
}
