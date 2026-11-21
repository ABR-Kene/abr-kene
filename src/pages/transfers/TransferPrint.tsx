import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Building2, Printer, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { STEP_LABELS, TYPE_META, doneSteps } from '@/data/transfers'
import { fmtDMY, fmtDMYHM, fmtMoney } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import type { TransferDoc, TransferItem, TransferStep, TransferType } from '@/types/db'

const SIZES = {
  A4: { w: '297mm', h: '210mm', text: 'text-[12px]' },
  A5: { w: '210mm', h: '148mm', text: 'text-[9.5px]' },
} as const

const TYPES: TransferType[] = ['food', 'beverage', 'general', 'spoilage']

/** Paper-style Internal Transfer / Spoil Report (A4 or A5 landscape) with print / save-as-PDF. */
export default function TransferPrint({ docId, onClose }: { docId: string; onClose: () => void }) {
  const [doc, setDoc] = useState<TransferDoc | null>(null)
  const [items, setItems] = useState<TransferItem[]>([])
  const [steps, setSteps] = useState<TransferStep[]>([])
  const [size, setSize] = useState<keyof typeof SIZES>('A4')

  useEffect(() => {
    Promise.all([
      supabase.from('transfer_docs').select('*').eq('id', docId).maybeSingle(),
      supabase.from('transfer_items').select('*').eq('doc_id', docId).order('line_no'),
      supabase.from('transfer_steps').select('*').eq('doc_id', docId).order('at'),
    ]).then(([d, i, s]) => {
      setDoc((d.data as TransferDoc | null) ?? null)
      setItems((i.data as TransferItem[]) ?? [])
      setSteps((s.data as TransferStep[]) ?? [])
    })
  }, [docId])

  // Page size for the browser's print dialog follows the chosen paper.
  useEffect(() => {
    const style = document.createElement('style')
    style.textContent = `@page { size: ${size} landscape; margin: 0 }`
    document.head.appendChild(style)
    return () => {
      style.remove()
    }
  }, [size])

  const done = doneSteps(steps)
  const total = items.reduce((s, i) => s + Number(i.amount), 0)
  const P = SIZES[size]

  return createPortal(
    <div id="print-portal" className="fixed inset-0 z-50 overflow-auto bg-black/60 p-3 sm:p-6">
      <div className="no-print mx-auto mb-3 flex max-w-[297mm] flex-wrap items-center justify-between gap-2 rounded-lg bg-white p-2">
        <div className="flex items-center gap-1 text-sm">
          ขนาดกระดาษ (แนวนอน):
          {(['A4', 'A5'] as const).map((k) => (
            <Button key={k} size="sm" variant={size === k ? 'default' : 'outline'} onClick={() => setSize(k)}>
              {k}
            </Button>
          ))}
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="accent" onClick={() => window.print()}>
            <Printer /> Print / Save as PDF
          </Button>
          <Button size="sm" variant="outline" onClick={onClose}>
            <X /> ปิด
          </Button>
        </div>
      </div>

      {!doc ? (
        <p className="text-center text-white">กำลังโหลด…</p>
      ) : (
        <div
          className={cn('print-paper mx-auto box-border bg-white p-[9mm] text-black shadow-xl', P.text)}
          style={{ width: P.w, minHeight: P.h, fontFamily: 'var(--font-body)' }}
        >
          {/* Header */}
          <div className="flex items-start justify-between border-b-2 border-[#253668] pb-2">
            <div className="flex items-center gap-3">
              <div className="flex size-12 items-center justify-center rounded bg-[#253668] text-[#cea449]">
                <Building2 className="size-7" />
              </div>
              <div>
                <p className="font-heading text-[1.5em] font-semibold leading-tight text-[#253668]">AWAY BANGKOK RIVERSIDE KENE</p>
                <p className="font-heading text-[1.15em] font-medium text-[#cea449]">Internal Transfer / Spoil Report</p>
              </div>
            </div>
            <div className="text-right leading-snug">
              <p>
                เลขที่ / No.: <b className="font-heading">{doc.doc_no}</b>
              </p>
              <p>
                วันที่ / Date: <b>{fmtDMY(doc.doc_date)}</b>
              </p>
            </div>
          </div>

          {/* Type + from/to */}
          <div className="mt-2 grid grid-cols-3 gap-3">
            <div className="col-span-3 flex flex-wrap gap-x-5 gap-y-1">
              {TYPES.map((t) => (
                <span key={t} className="flex items-center gap-1.5">
                  <span className="flex size-3.5 items-center justify-center border border-black text-[10px] leading-none">{doc.doc_type === t ? '✓' : ''}</span>
                  {TYPE_META[t].label}
                </span>
              ))}
            </div>
            <p>
              จาก / From: <b>{doc.from_dept}</b>
            </p>
            <p>
              ถึง / To: <b>{doc.to_dept}</b>
            </p>
            <p>
              หมายเหตุ / Remarks: <b>{doc.remarks ?? '-'}</b>
            </p>
          </div>

          {/* Items */}
          <table className="mt-2 w-full border-collapse border border-black">
            <thead>
              <tr className="bg-[#253668]/10">
                {['No.', 'Descriptions', 'Unit', 'Quantity', 'Cost', 'Amount'].map((h, i) => (
                  <th key={h} className={cn('border border-black px-1.5 py-1 font-semibold', i === 1 ? 'text-left' : 'text-center')}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={it.id}>
                  <td className="border border-black px-1.5 py-0.5 text-center">{i + 1}</td>
                  <td className="border border-black px-1.5 py-0.5">{it.description}</td>
                  <td className="border border-black px-1.5 py-0.5 text-center">{it.unit}</td>
                  <td className="border border-black px-1.5 py-0.5 text-right">{Number(it.quantity)}</td>
                  <td className="border border-black px-1.5 py-0.5 text-right">{Number(it.cost) ? fmtMoney(it.cost) : ''}</td>
                  <td className="border border-black px-1.5 py-0.5 text-right">{Number(it.amount) ? fmtMoney(it.amount) : ''}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td colSpan={5} className="border border-black px-1.5 py-1 text-right">
                  Total
                </td>
                <td className="border border-black px-1.5 py-1 text-right">{total ? fmtMoney(total) : '-'}</td>
              </tr>
            </tbody>
          </table>

          {/* Signatures: digital stamp above the dashed line, name and time below it */}
          <div className="mt-4 grid grid-cols-4 gap-4">
            {STEP_LABELS.map(({ step, en, th }) => {
              const s = done[step]
              return (
                <div key={step} className="text-center">
                  <p className="font-semibold">{en}</p>
                  <div className="flex h-[16mm] items-center justify-center">
                    {s && (
                      <div className="-rotate-2 rounded border-2 border-[#253668] px-2 py-0.5 leading-tight text-[#253668]">
                        <p className="font-heading font-semibold">{s.by_name}</p>
                        <p className="text-[0.8em] uppercase tracking-wide">Digital Stamp</p>
                      </div>
                    )}
                  </div>
                  <div className="border-t border-dashed border-black pt-1 leading-snug">
                    <p>{s ? s.by_position || ' ' : ' '}</p>
                    <p>{s ? fmtDMYHM(s.at) : ' '}</p>
                    <p className="text-[0.85em] text-gray-500">({th})</p>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>,
    document.body,
  )
}
