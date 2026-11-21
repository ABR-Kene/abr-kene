import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import { ArrowLeft, ImagePlus, Plus, Save, Trash2 } from 'lucide-react'

import PageHeader from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/context/AuthContext'
import { BEO_STATUS, BOOKING_TYPES, CC_DEPTS, breakdownTotal, normalizeBeoData, num, roomsTotal, totalCharge } from '@/data/beo'
import type { Bilingual, BeoData, BeoDoc, BeoStatus } from '@/data/beo'
import { fmtMoney, isoDate } from '@/lib/format'
import { signedUrls, uploadImageWithThumbnail } from '@/lib/images'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { ROLES } from '@/types'

const TABS = ['1. Header & Client', '2. Schedule & F&B', '3. Venue, AV & Signage', '4. Front Office & Rooming', '5. Breakdown & Billing'] as const

interface Head {
  beo_no: string; event_date: string; status: BeoStatus; account: string; contact: string; address: string; branch: string; tax_id: string; phone: string
  on_site_contact: string; post_as: string; booking_type: string; events_sales: string; sales_owner: string; venue: string; gtd_pax: string
}
const emptyHead = (): Head => ({
  beo_no: '', event_date: isoDate(), status: 'draft', account: '', contact: '', address: '', branch: '', tax_id: '', phone: '',
  on_site_contact: '', post_as: '', booking_type: BOOKING_TYPES[0], events_sales: '', sales_owner: '', venue: '', gtd_pax: '',
})

function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label>{label}</Label>
      {children}
    </div>
  )
}

/** Editable list of single-line strings with add / remove. */
function StringList({ label, value, onChange, placeholder }: { label: string; value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {value.map((v, i) => (
        <div key={i} className="flex gap-2">
          <Input value={v} placeholder={placeholder} onChange={(e) => onChange(value.map((x, k) => (k === i ? e.target.value : x)))} aria-label={`${label} ${i + 1}`} />
          <Button type="button" variant="ghost" size="icon" disabled={value.length === 1} onClick={() => onChange(value.filter((_, k) => k !== i))} aria-label="ลบ">
            <Trash2 className="size-4" />
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...value, ''])}>
        <Plus /> เพิ่มรายการ
      </Button>
    </div>
  )
}

/** Thai / English menu line editor. */
function BiList({ label, value, onChange }: { label: string; value: Bilingual[]; onChange: (v: Bilingual[]) => void }) {
  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      {value.map((v, i) => (
        <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2">
          <Input placeholder={`ไทย ${i + 1}`} value={v.th} onChange={(e) => onChange(value.map((x, k) => (k === i ? { ...x, th: e.target.value } : x)))} />
          <Input placeholder={`English ${i + 1}`} value={v.en} onChange={(e) => onChange(value.map((x, k) => (k === i ? { ...x, en: e.target.value } : x)))} />
          <Button type="button" variant="ghost" size="icon" disabled={value.length === 1} onClick={() => onChange(value.filter((_, k) => k !== i))} aria-label="ลบ">
            <Trash2 className="size-4" />
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...value, { th: '', en: '' }])}>
        <Plus /> เพิ่มรายการ
      </Button>
    </div>
  )
}

function BiPair({ label, value, onChange }: { label: string; value: Bilingual; onChange: (v: Bilingual) => void }) {
  return (
    <div className="grid grid-cols-[6rem_1fr_1fr] items-center gap-2">
      <Label>{label}</Label>
      <Input placeholder="ไทย" value={value.th} onChange={(e) => onChange({ ...value, th: e.target.value })} />
      <Input placeholder="English" value={value.en} onChange={(e) => onChange({ ...value, en: e.target.value })} />
    </div>
  )
}

/** Pick a person from the Sales & Marketing staff list (keeps a value that is no longer in the list). */
function StaffSelect({ value, staff, onChange }: { value: string; staff: { name: string; position: string }[]; onChange: (name: string, position: string) => void }) {
  const names = staff.some((s) => s.name === value) || !value ? staff : [{ name: value, position: '' }, ...staff]
  return (
    <Select value={value || undefined} onValueChange={(v) => onChange(v, staff.find((s) => s.name === v)?.position ?? '')}>
      <SelectTrigger><SelectValue placeholder={staff.length ? 'เลือกพนักงานแผนก Sales & Marketing' : 'ยังไม่มีพนักงานแผนกเซลล์'} /></SelectTrigger>
      <SelectContent>
        {names.map((s) => (
          <SelectItem key={s.name} value={s.name}>{s.name}{s.position ? ` — ${s.position}` : ''}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

export default function BeoForm({ editId, initial, onDone, onCancel }: { editId: string | null; initial?: { head: Partial<BeoDoc>; data: BeoData } | null; onDone: (id: string) => void; onCancel: () => void }) {
  const { user } = useAuth()
  const [tab, setTab] = useState(0)
  const [head, setHead] = useState<Head>(emptyHead())
  const [d, setD] = useState<BeoData>(normalizeBeoData(null))
  const [photo, setPhoto] = useState<{ path: string | null; thumb: string | null }>({ path: null, thumb: null })
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const [staff, setStaff] = useState<{ name: string; position: string }[]>([])

  useEffect(() => {
    supabase
      .from('profiles')
      .select('full_name, position')
      .eq('department', 'Sales & Marketing')
      .order('role_level')
      .order('full_name')
      .then(({ data }) => setStaff(((data as { full_name: string; position: string | null }[]) ?? []).map((r) => ({ name: r.full_name, position: r.position ?? '' }))))
  }, [])

  useEffect(() => {
    const apply = async (h: Partial<BeoDoc>, data: BeoData) => {
      setHead({
        ...emptyHead(),
        beo_no: h.beo_no ?? '', event_date: h.event_date ?? isoDate(), status: (h.status as BeoStatus) ?? 'draft', account: h.account ?? '', contact: h.contact ?? '', address: h.address ?? '',
        branch: h.branch ?? '', tax_id: h.tax_id ?? '', phone: h.phone ?? '', on_site_contact: h.on_site_contact ?? '', post_as: h.post_as ?? '', booking_type: h.booking_type ?? BOOKING_TYPES[0],
        events_sales: h.events_sales ?? '', sales_owner: h.sales_owner ?? '', venue: h.venue ?? '', gtd_pax: h.gtd_pax != null ? String(h.gtd_pax) : '',
      })
      setD(data)
      setPhoto({ path: h.setup_photo_path ?? null, thumb: h.setup_photo_thumb ?? null })
      if (h.setup_photo_thumb) setPhotoUrl((await signedUrls([h.setup_photo_thumb]))[h.setup_photo_thumb] ?? null)
    }
    if (editId) {
      supabase.from('beo_docs').select('*').eq('id', editId).maybeSingle().then(({ data }) => {
        const b = data as BeoDoc | null
        if (b) void apply(b, normalizeBeoData(b.data))
      })
    } else if (initial) {
      void apply(initial.head, initial.data)
    } else {
      supabase.rpc('next_beo_no').then(({ data }) => setHead((h) => ({ ...h, beo_no: (data as string) ?? '' })))
      setD((p) => ({
        ...p,
        issued: { name: user?.name ?? '', position: user?.position || ROLES.find((r) => r.level === user?.role)?.label || '', date: isoDate() },
      }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId])

  const setH = (patch: Partial<Head>) => setHead((h) => ({ ...h, ...patch }))
  const upd = <K extends keyof BeoData>(k: K, v: BeoData[K]) => setD((p) => ({ ...p, [k]: v }))
  const pax = num(head.gtd_pax)

  async function pickPhoto(f: File | undefined) {
    if (!f) return
    setUploading(true)
    try {
      const up = await uploadImageWithThumbnail(f, 'beo')
      setPhoto({ path: up.file_path, thumb: up.thumbnail_path })
      setPhotoUrl((await signedUrls([up.thumbnail_path]))[up.thumbnail_path] ?? null)
      toast.success('อัปโหลดรูปแล้ว (บันทึกเอกสารเพื่อยืนยัน)')
    } catch (e) {
      toast.error('อัปโหลดรูปไม่สำเร็จ', { description: e instanceof Error ? e.message : String(e) })
    }
    setUploading(false)
  }

  async function save() {
    if (!head.account.trim()) {
      setTab(0)
      return void toast.error('กรุณากรอก Account (ชื่อบริษัท)')
    }
    setSaving(true)
    try {
      const rooms = roomsTotal(d)
      const data: BeoData = {
        ...d,
        front_office: { ...d.front_office, total_rooms: d.front_office.total_rooms === '' ? rooms : d.front_office.total_rooms },
      }
      const row = {
        event_date: head.event_date, status: head.status, account: head.account.trim(), contact: head.contact || null, address: head.address || null, branch: head.branch || null,
        tax_id: head.tax_id || null, phone: head.phone || null, on_site_contact: head.on_site_contact || null, post_as: head.post_as || null, booking_type: head.booking_type || null,
        events_sales: head.events_sales || null, sales_owner: head.sales_owner || null, venue: head.venue || data.schedule[0]?.venue || null, gtd_pax: pax, data,
        setup_photo_path: photo.path, setup_photo_thumb: photo.thumb, updated_at: new Date().toISOString(),
      }
      let id = editId
      if (id) {
        const r = await supabase.from('beo_docs').update(row).eq('id', id)
        if (r.error) throw r.error
      } else {
        const no = head.beo_no || ((await supabase.rpc('next_beo_no')).data as string)
        const r = await supabase.from('beo_docs').insert({ ...row, beo_no: no, created_by: user?.id ?? null }).select('id').single()
        if (r.error || !r.data) throw r.error ?? new Error('บันทึกไม่สำเร็จ')
        id = r.data.id as string
      }
      toast.success('บันทึก BEO แล้ว')
      onDone(id!)
    } catch (e) {
      toast.error('บันทึกไม่สำเร็จ', { description: e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e) })
    }
    setSaving(false)
  }

  const sched = d.schedule
  const setSched = (i: number, p: Partial<(typeof sched)[number]>) => upd('schedule', sched.map((r, k) => (k === i ? { ...r, ...p } : r)))
  const fo = d.front_office
  const setFo = (p: Partial<typeof fo>) => upd('front_office', { ...fo, ...p })

  return (
    <div>
      <PageHeader
        title={editId ? `แก้ไข BEO ${head.beo_no}` : 'สร้าง BEO ใหม่'}
        description="Banquet Event Order"
        actions={
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onCancel}><ArrowLeft /> กลับ</Button>
            <Button variant="accent" size="sm" onClick={save} disabled={saving}><Save /> {saving ? 'กำลังบันทึก...' : 'บันทึก'}</Button>
          </div>
        }
      />

      <div role="tablist" className="mb-4 flex gap-1 overflow-x-auto rounded-lg bg-muted p-1">
        {TABS.map((t, i) => (
          <button key={t} role="tab" type="button" aria-selected={tab === i} onClick={() => setTab(i)}
            className={cn('shrink-0 rounded-md px-3 py-1.5 text-sm font-medium transition', tab === i ? 'bg-card text-primary shadow-xs' : 'text-muted-foreground hover:text-foreground')}>
            {t}
          </button>
        ))}
      </div>

      {tab === 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle className="text-base">ฝั่งลูกค้า (Client)</CardTitle></CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <Field label="Account (ชื่อบริษัท)" className="sm:col-span-2"><Input value={head.account} onChange={(e) => setH({ account: e.target.value })} /></Field>
              <Field label="Contact"><Input value={head.contact} onChange={(e) => setH({ contact: e.target.value })} /></Field>
              <Field label="Phone"><Input value={head.phone} onChange={(e) => setH({ phone: e.target.value })} /></Field>
              <Field label="Address" className="sm:col-span-2"><Textarea className="min-h-14" value={head.address} onChange={(e) => setH({ address: e.target.value })} /></Field>
              <Field label="Branch"><Input placeholder="00001" value={head.branch} onChange={(e) => setH({ branch: e.target.value })} /></Field>
              <Field label="Tax ID"><Input value={head.tax_id} onChange={(e) => setH({ tax_id: e.target.value })} /></Field>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle className="text-base">ฝั่งงาน (Event)</CardTitle></CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <Field label="BEO No. (รันอัตโนมัติ)"><Input value={head.beo_no} readOnly disabled /></Field>
              <Field label="Event Date"><Input type="date" value={head.event_date} onChange={(e) => setH({ event_date: e.target.value })} /></Field>
              <Field label="Venue"><Input value={head.venue} placeholder="เช่น Baan Sarin" onChange={(e) => setH({ venue: e.target.value })} /></Field>
              <Field label="GTD Pax"><Input type="number" min="0" value={head.gtd_pax} onChange={(e) => setH({ gtd_pax: e.target.value })} /></Field>
              <Field label="On site contact"><Input value={head.on_site_contact} onChange={(e) => setH({ on_site_contact: e.target.value })} /></Field>
              <Field label="Post As"><Input value={head.post_as} onChange={(e) => setH({ post_as: e.target.value })} /></Field>
              <Field label="Booking Type">
                <Select value={head.booking_type} onValueChange={(v) => setH({ booking_type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{BOOKING_TYPES.map((b) => <SelectItem key={b} value={b}>{b}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label="สถานะ">
                <Select value={head.status} onValueChange={(v) => setH({ status: v as BeoStatus })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{(Object.keys(BEO_STATUS) as BeoStatus[]).map((s) => <SelectItem key={s} value={s}>{BEO_STATUS[s].label}</SelectItem>)}</SelectContent>
                </Select>
              </Field>
              <Field label="Events Sales"><StaffSelect value={head.events_sales} staff={staff} onChange={(n) => setH({ events_sales: n })} /></Field>
              <Field label="Sales Owner"><StaffSelect value={head.sales_owner} staff={staff} onChange={(n) => setH({ sales_owner: n })} /></Field>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 1 && (
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">Schedule</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              <div className="hidden grid-cols-[1fr_1fr_1.2fr_1fr_4rem_4rem_4rem_2.5rem] gap-2 px-1 text-xs font-medium text-muted-foreground lg:grid">
                {['Time', 'Venue', 'Function', 'Set-up', 'GTD', 'EXP', 'SET', ''].map((h) => <span key={h}>{h}</span>)}
              </div>
              {sched.map((r, i) => (
                <div key={i} className="grid grid-cols-2 gap-2 rounded-lg border p-2 lg:grid-cols-[1fr_1fr_1.2fr_1fr_4rem_4rem_4rem_2.5rem] lg:border-0 lg:p-0">
                  <Input placeholder="Time" value={r.time} onChange={(e) => setSched(i, { time: e.target.value })} />
                  <Input placeholder="Venue" value={r.venue} onChange={(e) => setSched(i, { venue: e.target.value })} />
                  <Input placeholder="Function" value={r.function} onChange={(e) => setSched(i, { function: e.target.value })} />
                  <Input placeholder="Set-up" value={r.setup} onChange={(e) => setSched(i, { setup: e.target.value })} />
                  <Input type="number" placeholder="GTD" value={r.gtd} onChange={(e) => setSched(i, { gtd: e.target.value === '' ? '' : Number(e.target.value) })} />
                  <Input type="number" placeholder="EXP" value={r.exp} onChange={(e) => setSched(i, { exp: e.target.value === '' ? '' : Number(e.target.value) })} />
                  <Input type="number" placeholder="SET" value={r.set} onChange={(e) => setSched(i, { set: e.target.value === '' ? '' : Number(e.target.value) })} />
                  <Button type="button" variant="ghost" size="icon" disabled={sched.length === 1} onClick={() => upd('schedule', sched.filter((_, k) => k !== i))} aria-label="ลบแถว"><Trash2 className="size-4" /></Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => upd('schedule', [...sched, { time: '', venue: sched[sched.length - 1]?.venue ?? '', function: '', setup: '', gtd: '', exp: '', set: '' }])}><Plus /> เพิ่มแถว</Button>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle className="text-base">AM Coffee Break</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <Field label="เวลา"><Input value={d.am.time} onChange={(e) => upd('am', { ...d.am, time: e.target.value })} /></Field>
                <BiList label="รายการอาหาร (ไทย / English)" value={d.am.items} onChange={(items) => upd('am', { ...d.am, items })} />
                <Field label="หมายเหตุ (Coffee & Tea / น้ำดื่ม)"><Input value={d.am.note} onChange={(e) => upd('am', { ...d.am, note: e.target.value })} /></Field>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">PM Coffee Break</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                <Field label="เวลา"><Input value={d.pm.time} onChange={(e) => upd('pm', { ...d.pm, time: e.target.value })} /></Field>
                <BiList label="รายการอาหาร (ไทย / English)" value={d.pm.items} onChange={(items) => upd('pm', { ...d.pm, items })} />
                <Field label="หมายเหตุ (Coffee & Tea / น้ำดื่ม)"><Input value={d.pm.note} onChange={(e) => upd('pm', { ...d.pm, note: e.target.value })} /></Field>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader><CardTitle className="text-base">Lunch / Dinner</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              <Field label="เวลา" className="max-w-xs"><Input value={d.lunch.time} onChange={(e) => upd('lunch', { ...d.lunch, time: e.target.value })} /></Field>
              <BiPair label="Starter" value={d.lunch.starter} onChange={(v) => upd('lunch', { ...d.lunch, starter: v })} />
              <BiPair label="Soup" value={d.lunch.soup} onChange={(v) => upd('lunch', { ...d.lunch, soup: v })} />
              <BiPair label="Main Dish" value={d.lunch.main} onChange={(v) => upd('lunch', { ...d.lunch, main: v })} />
              <BiPair label="Dessert" value={d.lunch.dessert} onChange={(v) => upd('lunch', { ...d.lunch, dessert: v })} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">BEVERAGE</CardTitle></CardHeader>
            <CardContent><BiList label="เช่น Free flow Coffee & Tea" value={d.beverage} onChange={(v) => upd('beverage', v)} /></CardContent>
          </Card>
        </div>
      )}

      {tab === 2 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle className="text-base">BANQUET: VENUE SET UP / LINEN</CardTitle></CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-[1fr_16rem]">
              <StringList label="รายการอุปกรณ์ (เช่น U-Shape + เก้าอี้, รางปลั๊ก, Flipchart)" value={d.setup} onChange={(v) => upd('setup', v)} />
              <div className="space-y-2">
                <Label>รูปถ่ายตัวอย่างการจัดห้อง (Setup Photo)</Label>
                <div className="flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg border bg-muted/40">
                  {photoUrl ? <img src={photoUrl} alt="Setup Photo" className="size-full object-contain" /> : <span className="text-xs text-muted-foreground">ยังไม่มีรูป</span>}
                </div>
                <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => { void pickPhoto(e.target.files?.[0]); e.target.value = '' }} />
                <div className="flex gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={uploading} onClick={() => fileRef.current?.click()}><ImagePlus /> {uploading ? 'กำลังอัปโหลด...' : 'อัปโหลดรูป'}</Button>
                  {photo.path && <Button type="button" variant="ghost" size="sm" onClick={() => { setPhoto({ path: null, thumb: null }); setPhotoUrl(null) }}>ลบรูป</Button>}
                </div>
              </div>
            </CardContent>
          </Card>
          <Card><CardHeader><CardTitle className="text-base">AV / LIGHTING / ENGINEERING</CardTitle></CardHeader><CardContent><StringList label="ไมค์, TV/HDMI, Sound system, Staff stand by" value={d.av} onChange={(v) => upd('av', v)} /></CardContent></Card>
          <Card><CardHeader><CardTitle className="text-base">SIGNAGE & ARTIST</CardTitle></CardHeader><CardContent><StringList label="ข้อความขึ้นป้าย, โลโก้, ชื่อห้อง, วันที่" value={d.signage} onChange={(v) => upd('signage', v)} /></CardContent></Card>
          <Card><CardHeader><CardTitle className="text-base">HOUSEKEEPING</CardTitle></CardHeader><CardContent><StringList label="รายการ" value={d.housekeeping} onChange={(v) => upd('housekeeping', v)} /></CardContent></Card>
          <Card><CardHeader><CardTitle className="text-base">FLORIST</CardTitle></CardHeader><CardContent><StringList label="รายการ" value={d.florist} onChange={(v) => upd('florist', v)} /></CardContent></Card>
          <Card className="lg:col-span-2"><CardHeader><CardTitle className="text-base">SPECIAL REQUIREMENT (SEC)</CardTitle></CardHeader><CardContent><StringList label="ความต้องการพิเศษ" value={d.sec} onChange={(v) => upd('sec', v)} /></CardContent></Card>
        </div>
      )}

      {tab === 3 && (
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">ข้อมูลห้องพัก</CardTitle></CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <Field label="Check-in"><Input type="date" value={fo.checkin} onChange={(e) => setFo({ checkin: e.target.value })} /></Field>
              <Field label="Check-out"><Input type="date" value={fo.checkout} onChange={(e) => setFo({ checkout: e.target.value })} /></Field>
              <div className="space-y-2 sm:col-span-2">
                <Label>ประเภทและจำนวนห้อง</Label>
                {fo.room_types.map((r, i) => (
                  <div key={i} className="grid grid-cols-[1fr_6rem_auto] gap-2">
                    <Input placeholder="Room type" value={r.type} onChange={(e) => setFo({ room_types: fo.room_types.map((x, k) => (k === i ? { ...x, type: e.target.value } : x)) })} />
                    <Input type="number" min="0" placeholder="จำนวน" value={r.qty} onChange={(e) => setFo({ room_types: fo.room_types.map((x, k) => (k === i ? { ...x, qty: e.target.value === '' ? '' : Number(e.target.value) } : x)) })} />
                    <Button type="button" variant="ghost" size="icon" disabled={fo.room_types.length === 1} onClick={() => setFo({ room_types: fo.room_types.filter((_, k) => k !== i) })} aria-label="ลบ"><Trash2 className="size-4" /></Button>
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" onClick={() => setFo({ room_types: [...fo.room_types, { type: '', qty: '' }] })}><Plus /> เพิ่มประเภทห้อง</Button>
              </div>
              <Field label={`Total Rooms (คำนวณให้ ${roomsTotal(d)})`}><Input type="number" min="0" placeholder={String(roomsTotal(d))} value={fo.total_rooms} onChange={(e) => setFo({ total_rooms: e.target.value === '' ? '' : Number(e.target.value) })} /></Field>
              <Field label="Total Expenses"><Input value={fo.total_expenses} onChange={(e) => setFo({ total_expenses: e.target.value })} /></Field>
              <Field label="หมายเหตุ (ฝากกระเป๋า / ป้ายชื่อ)" className="sm:col-span-2"><Textarea className="min-h-14" value={fo.note} onChange={(e) => setFo({ note: e.target.value })} /></Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Rooming List</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {d.rooming.map((r, i) => (
                <div key={i} className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_1fr_2.5rem]">
                  <Input placeholder="Room Type (เช่น Twin room 1)" value={r.room_type} onChange={(e) => upd('rooming', d.rooming.map((x, k) => (k === i ? { ...x, room_type: e.target.value } : x)))} />
                  <Input placeholder="Guest 1" value={r.guest1} onChange={(e) => upd('rooming', d.rooming.map((x, k) => (k === i ? { ...x, guest1: e.target.value } : x)))} />
                  <Input placeholder="Guest 2" value={r.guest2} onChange={(e) => upd('rooming', d.rooming.map((x, k) => (k === i ? { ...x, guest2: e.target.value } : x)))} />
                  <Button type="button" variant="ghost" size="icon" disabled={d.rooming.length === 1} onClick={() => upd('rooming', d.rooming.filter((_, k) => k !== i))} aria-label="ลบ"><Trash2 className="size-4" /></Button>
                </div>
              ))}
              <Button type="button" variant="outline" size="sm" onClick={() => upd('rooming', [...d.rooming, { room_type: '', guest1: '', guest2: '' }])}><Plus /> เพิ่มแถว</Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Tax Invoice Info</CardTitle></CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <Field label="ชื่อบริษัท (ภาษาไทย)" className="sm:col-span-2"><Input value={d.tax_invoice.company_th} onChange={(e) => upd('tax_invoice', { ...d.tax_invoice, company_th: e.target.value })} /></Field>
              <Field label="ที่อยู่" className="sm:col-span-2"><Textarea className="min-h-14" value={d.tax_invoice.address} onChange={(e) => upd('tax_invoice', { ...d.tax_invoice, address: e.target.value })} /></Field>
              <Field label="เลขผู้เสียภาษี"><Input value={d.tax_invoice.tax_id} onChange={(e) => upd('tax_invoice', { ...d.tax_invoice, tax_id: e.target.value })} /></Field>
              <Field label="สาขา"><Input value={d.tax_invoice.branch} onChange={(e) => upd('tax_invoice', { ...d.tax_invoice, branch: e.target.value })} /></Field>
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 4 && (
        <div className="space-y-4">
          <Card>
            <CardHeader><CardTitle className="text-base">INTERNAL BREAKDOWN</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {d.breakdown.map((r, i) => (
                <div key={i} className="grid grid-cols-[1fr_9rem_auto] gap-2">
                  <Input placeholder="รายการ" value={r.item} onChange={(e) => upd('breakdown', d.breakdown.map((x, k) => (k === i ? { ...x, item: e.target.value } : x)))} />
                  <Input type="number" min="0" step="any" placeholder="Baht" value={r.amount} onChange={(e) => upd('breakdown', d.breakdown.map((x, k) => (k === i ? { ...x, amount: e.target.value === '' ? '' : Number(e.target.value) } : x)))} />
                  <Button type="button" variant="ghost" size="icon" disabled={d.breakdown.length === 1} onClick={() => upd('breakdown', d.breakdown.filter((_, k) => k !== i))} aria-label="ลบ"><Trash2 className="size-4" /></Button>
                </div>
              ))}
              <div className="flex items-center justify-between border-t pt-2">
                <Button type="button" variant="outline" size="sm" onClick={() => upd('breakdown', [...d.breakdown, { item: '', amount: '' }])}><Plus /> เพิ่มรายการ</Button>
                <p className="font-heading text-primary">Total Baht net / pax <span className="ml-2 tabular-nums">{fmtMoney(breakdownTotal(d))}</span></p>
              </div>
              <Field label="Special Requirement (ภายใน)"><Textarea className="min-h-14" value={d.special} onChange={(e) => upd('special', e.target.value)} /></Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">BILLING INSTRUCTIONS</CardTitle></CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <Field label="Master Account" className="sm:col-span-2"><Input value={d.billing.master_account} onChange={(e) => upd('billing', { ...d.billing, master_account: e.target.value })} /></Field>
              <Field label="Package Rate (Baht / pax)"><Input type="number" min="0" step="any" value={d.billing.rate} onChange={(e) => upd('billing', { ...d.billing, rate: e.target.value === '' ? '' : Number(e.target.value) })} /></Field>
              <Field label="GTD (จากแท็บ 1)"><Input value={pax} readOnly disabled /></Field>
              <p className="rounded-md bg-muted/60 px-3 py-2 text-sm sm:col-span-2">
                Total Charge = {fmtMoney(num(d.billing.rate))} x {pax} = <b className="tabular-nums text-primary">{fmtMoney(totalCharge(d, pax))} Baht</b>
              </p>
              <Field label="Authorized person"><Input value={d.billing.authorized} onChange={(e) => upd('billing', { ...d.billing, authorized: e.target.value })} /></Field>
              <Field label="Deposit & Payment Settlement"><Textarea className="min-h-14" value={d.billing.deposit} onChange={(e) => upd('billing', { ...d.billing, deposit: e.target.value })} /></Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">OTHER DEPARTMENTS (CC)</CardTitle></CardHeader>
            <CardContent className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {CC_DEPTS.map((c) => (
                <label key={c} className="flex cursor-pointer items-center gap-2 text-sm">
                  <input type="checkbox" className="size-4 accent-[#253668]" checked={d.cc.includes(c)} onChange={(e) => upd('cc', e.target.checked ? [...d.cc, c] : d.cc.filter((x) => x !== c))} />
                  {c}
                </label>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Issued (BEO)s by</CardTitle></CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-3">
              <Field label="ชื่อเซลล์ (จากรายชื่อแผนก Sales & Marketing)"><StaffSelect value={d.issued.name} staff={staff} onChange={(n, pos) => upd('issued', { ...d.issued, name: n, position: pos || d.issued.position })} /></Field>
              <Field label="ตำแหน่ง"><Input value={d.issued.position} onChange={(e) => upd('issued', { ...d.issued, position: e.target.value })} /></Field>
              <Field label="วันที่ออกเอกสาร"><Input type="date" value={d.issued.date} onChange={(e) => upd('issued', { ...d.issued, date: e.target.value })} /></Field>
            </CardContent>
          </Card>
        </div>
      )}

      <div className="mt-4 flex justify-between">
        <Button variant="outline" disabled={tab === 0} onClick={() => setTab(tab - 1)}>ก่อนหน้า</Button>
        {tab < 4 ? <Button onClick={() => setTab(tab + 1)}>ถัดไป</Button> : <Button variant="accent" onClick={save} disabled={saving}><Save /> บันทึก</Button>}
      </div>
    </div>
  )
}
