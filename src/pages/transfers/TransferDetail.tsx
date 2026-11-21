import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { ArrowLeft, Check, FileText, Pencil, X } from 'lucide-react'

import PageHeader from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAuth } from '@/context/AuthContext'
import { STATUS_META, STEP_LABELS, TYPE_META, canActOnStep, canEditCost, canEditDoc, doneSteps, nextStep } from '@/data/transfers'
import { fmtDMY, fmtDMYHM, fmtMoney } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { ROLES } from '@/types'
import type { TransferDoc, TransferItem, TransferStep } from '@/types/db'
import TransferPrint from './TransferPrint'

export default function TransferDetail({ docId, onBack, onEdit }: { docId: string; onBack: () => void; onEdit: () => void }) {
  const { user } = useAuth()
  const [doc, setDoc] = useState<TransferDoc | null>(null)
  const [items, setItems] = useState<TransferItem[]>([])
  const [steps, setSteps] = useState<TransferStep[]>([])
  const [costs, setCosts] = useState<Record<string, string>>({})
  const [reason, setReason] = useState('')
  const [rejecting, setRejecting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [print, setPrint] = useState(false)

  const load = useCallback(async () => {
    const [d, i, s] = await Promise.all([
      supabase.from('transfer_docs').select('*').eq('id', docId).maybeSingle(),
      supabase.from('transfer_items').select('*').eq('doc_id', docId).order('line_no'),
      supabase.from('transfer_steps').select('*').eq('doc_id', docId).order('at'),
    ])
    setDoc(d.data as TransferDoc | null)
    const its = (i.data as TransferItem[]) ?? []
    setItems(its)
    setCosts(Object.fromEntries(its.map((x) => [x.id, String(Number(x.cost))])))
    setSteps((s.data as TransferStep[]) ?? [])
  }, [docId])

  useEffect(() => {
    void load()
  }, [load])

  if (!user || !doc) return <p className="p-6 text-sm text-muted-foreground">กำลังโหลด...</p>

  const done = doneSteps(steps)
  const step = nextStep(doc.status)
  const canAct = canActOnStep(user, doc)
  const costing = step === 4 && canEditCost(user)
  const position = user.position || ROLES.find((r) => r.level === user.role)?.label || ''
  const amountOf = (it: TransferItem) => Math.round(Number(it.quantity) * Number(costs[it.id] ?? it.cost) * 100) / 100
  const total = items.reduce((s, it) => s + (costing ? amountOf(it) : Number(it.amount)), 0)

  async function approve() {
    if (!user || !doc || !step) return
    setBusy(true)
    try {
      if (step === 4) {
        for (const it of items) {
          const c = Number(costs[it.id])
          if (!Number.isFinite(c) || c <= 0) throw new Error(`กรุณากรอก Cost ของรายการที่ ${it.line_no}`)
        }
        for (const it of items) {
          const r = await supabase.from('transfer_items').update({ cost: Number(costs[it.id]), amount: amountOf(it) }).eq('id', it.id)
          if (r.error) throw r.error
        }
      }
      const status = step === 2 ? 'pending_approve' : step === 3 ? 'pending_cost' : 'completed'
      const st = await supabase.from('transfer_steps').insert({ doc_id: doc.id, step, action: 'done', by_id: user.id, by_name: user.name, by_position: position })
      if (st.error) throw st.error
      const up = await supabase.from('transfer_docs').update({ status, total: step === 4 ? total : doc.total, updated_at: new Date().toISOString() }).eq('id', doc.id)
      if (up.error) throw up.error
      toast.success(step === 4 ? 'ลงต้นทุนและปิดเอกสารแล้ว' : 'บันทึกขั้นตอนแล้ว')
      await load()
    } catch (e) {
      toast.error('ดำเนินการไม่สำเร็จ', { description: e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e) })
    }
    setBusy(false)
  }

  async function reject() {
    if (!user || !doc || !step) return
    if (!reason.trim()) return void toast.error('กรุณาระบุเหตุผลในการปฏิเสธ')
    setBusy(true)
    try {
      const st = await supabase.from('transfer_steps').insert({ doc_id: doc.id, step, action: 'reject', by_id: user.id, by_name: user.name, by_position: position, reason: reason.trim() })
      if (st.error) throw st.error
      const up = await supabase.from('transfer_docs').update({ status: 'rejected', reject_reason: reason.trim(), rejected_at_step: step, updated_at: new Date().toISOString() }).eq('id', doc.id)
      if (up.error) throw up.error
      toast.success('ปฏิเสธเอกสารแล้ว')
      setRejecting(false)
      setReason('')
      await load()
    } catch (e) {
      toast.error('ดำเนินการไม่สำเร็จ', { description: e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e) })
    }
    setBusy(false)
  }

  const rejectedStep = doc.status === 'rejected' ? doc.rejected_at_step : null
  const rejectLog = [...steps].reverse().find((s) => s.action === 'reject')

  return (
    <div>
      <PageHeader
        title={doc.doc_no}
        description={`${fmtDMY(doc.doc_date)} · ${doc.from_dept} → ${doc.to_dept}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={onBack}><ArrowLeft /> กลับ</Button>
            {canEditDoc(user, doc) && <Button variant="outline" size="sm" onClick={onEdit}><Pencil /> แก้ไข</Button>}
            <Button variant="accent" size="sm" onClick={() => setPrint(true)}><FileText /> ดู PDF / พิมพ์</Button>
          </div>
        }
      />

      {/* 4-step stepper */}
      <Card className="mb-4">
        <CardContent>
          <ol className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {STEP_LABELS.map((s) => {
              const rec = done[s.step]
              const isCurrent = step === s.step
              const isRejected = rejectedStep === s.step
              return (
                <li key={s.step} className={cn('rounded-lg border p-3', rec && 'border-emerald-300 bg-emerald-50', isCurrent && 'border-primary ring-2 ring-primary/30', isRejected && 'border-red-300 bg-red-50')}>
                  <div className="flex items-center gap-2">
                    <span className={cn('flex size-6 items-center justify-center rounded-full text-xs font-semibold', rec ? 'bg-emerald-600 text-white' : isRejected ? 'bg-red-600 text-white' : 'bg-muted text-muted-foreground')}>
                      {rec ? <Check className="size-3.5" /> : isRejected ? <X className="size-3.5" /> : s.step}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium leading-tight">{s.en}</p>
                      <p className="text-xs text-muted-foreground">{s.th}</p>
                    </div>
                  </div>
                  {rec ? (
                    <div className="mt-2 text-xs">
                      <p className="font-medium">{rec.by_name}</p>
                      <p className="text-muted-foreground">{rec.by_position}</p>
                      <p className="text-muted-foreground">{fmtDMYHM(rec.at)}</p>
                    </div>
                  ) : (
                    <p className="mt-2 text-xs text-muted-foreground">{isCurrent ? 'รอดำเนินการ' : isRejected ? 'ถูกปฏิเสธ' : '—'}</p>
                  )}
                </li>
              )
            })}
          </ol>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className={cn('rounded-md border px-2 py-0.5 text-xs font-medium', STATUS_META[doc.status].badge)}>{STATUS_META[doc.status].label}</span>
            <span className={cn('rounded-md border px-2 py-0.5 text-xs font-medium', TYPE_META[doc.doc_type].badge)}>{TYPE_META[doc.doc_type].label}</span>
          </div>
          {doc.status === 'rejected' && (
            <p className="mt-3 rounded-md bg-red-50 p-3 text-sm text-red-800">
              ปฏิเสธโดย {rejectLog?.by_name ?? '-'} {rejectLog ? `(${fmtDMYHM(rejectLog.at)})` : ''} — เหตุผล: {doc.reject_reason}
              <br />
              <span className="text-xs">ผู้จัดทำสามารถแก้ไขและส่งใหม่ได้</span>
            </p>
          )}
        </CardContent>
      </Card>

      <Card className="mb-4">
        <CardHeader><CardTitle className="text-base">รายการสินค้า</CardTitle></CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">No.</TableHead>
                  <TableHead>Descriptions</TableHead>
                  <TableHead>Unit</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  <TableHead className="text-right">Cost</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((it) => (
                  <TableRow key={it.id}>
                    <TableCell>{it.line_no}</TableCell>
                    <TableCell>{it.description}</TableCell>
                    <TableCell>{it.unit}</TableCell>
                    <TableCell className="text-right tabular-nums">{Number(it.quantity)}</TableCell>
                    <TableCell className="text-right">
                      {costing ? (
                        <Input type="number" min="0" step="any" className="ml-auto w-28 text-right" value={costs[it.id] ?? ''} onChange={(e) => setCosts((c) => ({ ...c, [it.id]: e.target.value }))} aria-label={`Cost ${it.line_no}`} />
                      ) : (
                        <span className="tabular-nums">{fmtMoney(Number(it.cost))}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{fmtMoney(costing ? amountOf(it) : Number(it.amount))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
              <TableFooter>
                <TableRow>
                  <TableCell colSpan={5} className="text-right font-semibold">Total</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{fmtMoney(total)}</TableCell>
                </TableRow>
              </TableFooter>
            </Table>
          </div>
          {doc.remarks && <p className="border-t p-3 text-sm text-muted-foreground">หมายเหตุ: {doc.remarks}</p>}
        </CardContent>
      </Card>

      {step && canAct && (
        <Card className="mb-4">
          <CardContent className="space-y-3">
            <p className="text-sm font-medium">
              ขั้นตอนที่ {step}: {STEP_LABELS[step - 1].en} ({STEP_LABELS[step - 1].th})
              {step === 4 && ' — กรอก Cost ทุกรายการแล้วกดปิดเอกสาร'}
            </p>
            {rejecting ? (
              <div className="space-y-2">
                <Textarea placeholder="ระบุเหตุผลในการปฏิเสธ (จำเป็น)" value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-16" />
                <div className="flex gap-2">
                  <Button variant="destructive" disabled={busy} onClick={reject}>ยืนยันปฏิเสธ</Button>
                  <Button variant="outline" onClick={() => { setRejecting(false); setReason('') }}>ยกเลิก</Button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button variant="accent" disabled={busy} onClick={approve}>
                  <Check /> {step === 2 ? 'รับของแล้ว' : step === 3 ? 'อนุมัติ' : 'ลงต้นทุนและปิดเอกสาร'}
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => setRejecting(true)}>
                  <X /> Reject
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle className="text-base">ประวัติการดำเนินการ</CardTitle></CardHeader>
        <CardContent>
          <ul className="space-y-2 text-sm">
            {steps.map((s) => (
              <li key={s.id} className="flex flex-wrap gap-x-2">
                <span className="text-muted-foreground">{fmtDMYHM(s.at)}</span>
                <span className="font-medium">{s.by_name}</span>
                <span className="text-muted-foreground">({s.by_position})</span>
                <span>{s.action === 'done' ? `ทำขั้นตอน ${STEP_LABELS[s.step - 1].en}` : `ปฏิเสธ: ${s.reason}`}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
      {print && <TransferPrint docId={doc.id} onClose={() => setPrint(false)} />}
    </div>
  )
}
