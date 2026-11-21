import { useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { ArrowLeft, Lock, Plus, Save, Trash2 } from 'lucide-react'

import PageHeader from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/context/AuthContext'
import { TYPE_META, canEditCost } from '@/data/transfers'
import { fmtMoney, isoDate } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { DEPARTMENTS, ROLES } from '@/types'
import type { TransferDoc, TransferItem, TransferType } from '@/types/db'

interface Row {
  description: string
  unit: string
  quantity: string
  cost: string
}

const emptyRow = (): Row => ({ description: '', unit: '', quantity: '', cost: '0' })
const num = (v: string) => (Number.isFinite(Number(v)) ? Number(v) : 0)
const amountOf = (r: Row) => Math.round(num(r.quantity) * num(r.cost) * 100) / 100

/** Create or edit a document. Cost / Amount are editable only for Accounting (Cost Controller) and Admin. */
export default function TransferForm({ editId, onDone, onCancel }: { editId: string | null; onDone: (id: string) => void; onCancel: () => void }) {
  const { user } = useAuth()
  const [type, setType] = useState<TransferType>('food')
  const [from, setFrom] = useState<string>(user?.department ?? '')
  const [to, setTo] = useState<string>('')
  const [date, setDate] = useState(isoDate())
  const [remarks, setRemarks] = useState('')
  const [rows, setRows] = useState<Row[]>([emptyRow()])
  const [existing, setExisting] = useState<TransferDoc | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!editId) return
    Promise.all([
      supabase.from('transfer_docs').select('*').eq('id', editId).maybeSingle(),
      supabase.from('transfer_items').select('*').eq('doc_id', editId).order('line_no'),
    ]).then(([d, i]) => {
      const doc = d.data as TransferDoc | null
      if (!doc) return
      setExisting(doc)
      setType(doc.doc_type)
      setFrom(doc.from_dept)
      setTo(doc.to_dept)
      setDate(doc.doc_date)
      setRemarks(doc.remarks ?? '')
      const items = (i.data as TransferItem[]) ?? []
      setRows(items.length ? items.map((x) => ({ description: x.description, unit: x.unit ?? '', quantity: String(Number(x.quantity)), cost: String(Number(x.cost)) })) : [emptyRow()])
    })
  }, [editId])

  const total = useMemo(() => rows.reduce((s, r) => s + amountOf(r), 0), [rows])

  if (!user) return null
  const costEditable = canEditCost(user)
  const setRow = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!user) return
    if (!from || !to) return void toast.error('กรุณาเลือกแผนกต้นทางและปลายทาง')
    if (from === to && type !== 'spoilage') return void toast.error('แผนกต้นทางและปลายทางต้องไม่เหมือนกัน')
    const valid = rows.filter((r) => r.description.trim())
    if (valid.length === 0) return void toast.error('กรุณาเพิ่มรายการสินค้าอย่างน้อย 1 รายการ')
    if (valid.some((r) => num(r.quantity) <= 0)) return void toast.error('จำนวน (Quantity) ต้องมากกว่า 0')

    setSaving(true)
    try {
      const position = user.position || ROLES.find((r) => r.level === user.role)?.label || ''
      let id = editId
      const sum = valid.reduce((s, r) => s + amountOf(r), 0)
      const header = { doc_type: type, doc_date: date, from_dept: from, to_dept: to, remarks: remarks.trim() || null, total: sum }

      if (!id) {
        const no = await supabase.rpc('next_transfer_no')
        if (no.error || !no.data) throw no.error ?? new Error('สร้างเลขที่เอกสารไม่สำเร็จ')
        const ins = await supabase
          .from('transfer_docs')
          .insert({ ...header, doc_no: no.data as string, status: 'pending_receive', created_by: user.id })
          .select('id')
          .single()
        if (ins.error || !ins.data) throw ins.error ?? new Error('บันทึกเอกสารไม่สำเร็จ')
        id = ins.data.id as string
      } else {
        // Editing (or re-submitting a rejected document) restarts the approval chain.
        const upd = await supabase
          .from('transfer_docs')
          .update({ ...header, status: 'pending_receive', reject_reason: null, rejected_at_step: null, updated_at: new Date().toISOString() })
          .eq('id', id)
        if (upd.error) throw upd.error
        await supabase.from('transfer_steps').delete().eq('doc_id', id)
        await supabase.from('transfer_items').delete().eq('doc_id', id)
      }

      const items = valid.map((r, i) => ({
        doc_id: id,
        line_no: i + 1,
        description: r.description.trim(),
        unit: r.unit.trim() || null,
        quantity: num(r.quantity),
        cost: num(r.cost),
        amount: amountOf(r),
      }))
      const it = await supabase.from('transfer_items').insert(items)
      if (it.error) throw it.error
      const st = await supabase
        .from('transfer_steps')
        .insert({ doc_id: id, step: 1, action: 'done', by_id: user.id, by_name: user.name, by_position: position })
      if (st.error) throw st.error

      toast.success(editId ? 'บันทึกและส่งเอกสารใหม่แล้ว' : 'สร้างเอกสารแล้ว รอผู้รับของ')
      onDone(id!)
    } catch (err) {
      toast.error('บันทึกไม่สำเร็จ', { description: err instanceof Error ? err.message : String((err as { message?: string })?.message ?? err) })
    }
    setSaving(false)
  }

  return (
    <div>
      <PageHeader
        title={existing ? `แก้ไขเอกสาร ${existing.doc_no}` : 'สร้างเอกสารใหม่'}
        description="Internal Transfer / Spoil Report"
        actions={
          <Button variant="outline" size="sm" onClick={onCancel}>
            <ArrowLeft /> กลับ
          </Button>
        }
      />
      <form onSubmit={submit} className="space-y-4">
        <Card>
          <CardContent className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2 sm:col-span-3">
              <Label>ประเภท</Label>
              <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="ประเภทเอกสาร">
                {(Object.keys(TYPE_META) as TransferType[]).map((t) => (
                  <label
                    key={t}
                    className={cn(
                      'flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm',
                      type === t ? 'border-primary bg-primary/5 ring-2 ring-primary' : 'hover:bg-muted/50',
                    )}
                  >
                    <input type="radio" name="doc_type" value={t} checked={type === t} onChange={() => setType(t)} className="size-4 accent-[#253668]" />
                    <span className={cn('rounded border px-1.5 text-xs', TYPE_META[t].badge)}>{TYPE_META[t].label}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <Label>แผนกต้นทาง (From)</Label>
              <Select value={from} onValueChange={setFrom}>
                <SelectTrigger>
                  <SelectValue placeholder="เลือกแผนก" />
                </SelectTrigger>
                <SelectContent>
                  {DEPARTMENTS.map((d) => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>แผนกปลายทาง (To)</Label>
              <Select value={to} onValueChange={setTo}>
                <SelectTrigger>
                  <SelectValue placeholder="เลือกแผนก" />
                </SelectTrigger>
                <SelectContent>
                  {DEPARTMENTS.map((d) => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="tf-date">วันที่ (Date)</Label>
              <Input id="tf-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            </div>
            <div className="space-y-2 sm:col-span-3">
              <Label htmlFor="tf-remarks">หมายเหตุ</Label>
              <Textarea id="tf-remarks" value={remarks} onChange={(e) => setRemarks(e.target.value)} className="min-h-14" />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle className="text-base">รายการสินค้า</CardTitle>
            {!costEditable && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Lock className="size-3.5" /> Cost / Amount กรอกโดยแผนกบัญชี (Cost Controller) หรือ Admin
              </span>
            )}
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="hidden grid-cols-[2.5rem_1fr_6rem_6rem_7rem_8rem_2.5rem] gap-2 px-1 text-xs font-medium text-muted-foreground sm:grid">
              <span>No.</span>
              <span>Descriptions</span>
              <span>Unit</span>
              <span>Quantity</span>
              <span>Cost</span>
              <span className="text-right">Amount</span>
              <span />
            </div>
            {rows.map((r, i) => (
              <div key={i} className="grid grid-cols-2 gap-2 rounded-lg border p-2 sm:grid-cols-[2.5rem_1fr_6rem_6rem_7rem_8rem_2.5rem] sm:items-center sm:border-0 sm:p-0">
                <span className="text-sm text-muted-foreground sm:text-center">{i + 1}</span>
                <Input
                  className="col-span-2 sm:col-span-1"
                  placeholder="รายละเอียดสินค้า"
                  value={r.description}
                  onChange={(e) => setRow(i, { description: e.target.value })}
                  aria-label={`Descriptions ${i + 1}`}
                />
                <Input placeholder="Unit" value={r.unit} onChange={(e) => setRow(i, { unit: e.target.value })} aria-label={`Unit ${i + 1}`} />
                <Input type="number" min="0" step="any" placeholder="Qty" value={r.quantity} onChange={(e) => setRow(i, { quantity: e.target.value })} aria-label={`Quantity ${i + 1}`} />
                <Input
                  type="number"
                  min="0"
                  step="any"
                  value={r.cost}
                  readOnly={!costEditable}
                  disabled={!costEditable}
                  onChange={(e) => setRow(i, { cost: e.target.value })}
                  aria-label={`Cost ${i + 1}`}
                />
                <p className="rounded-md bg-muted/60 px-2 py-2 text-right text-sm tabular-nums" aria-label={`Amount ${i + 1}`}>
                  {fmtMoney(amountOf(r))}
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={rows.length === 1}
                  onClick={() => setRows((rs) => rs.filter((_, k) => k !== i))}
                  aria-label={`ลบแถว ${i + 1}`}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
              <Button type="button" variant="outline" size="sm" onClick={() => setRows((rs) => [...rs, emptyRow()])}>
                <Plus /> เพิ่มรายการ
              </Button>
              <p className="font-heading text-lg text-primary">
                Total <span className="ml-2 tabular-nums">{fmtMoney(total)}</span>
              </p>
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            ยกเลิก
          </Button>
          <Button type="submit" variant="accent" disabled={saving}>
            <Save /> {saving ? 'กำลังบันทึก...' : editId ? 'บันทึกและส่งใหม่' : 'สร้างเอกสาร'}
          </Button>
        </div>
      </form>
    </div>
  )
}
