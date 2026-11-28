import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Printer, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { fmtDMYHM } from '@/lib/format'
import type { DeptSummary, MatrixRow } from './sopExport'

/** A4 landscape executive report; "Print / Save as PDF" uses the browser dialog. */
export default function SopComplianceReport({
  courses,
  rows,
  summary,
  scopeLabel,
  onClose,
}: {
  courses: string[]
  rows: MatrixRow[]
  summary: DeptSummary[]
  scopeLabel: string
  onClose: () => void
}) {
  useEffect(() => {
    const style = document.createElement('style')
    style.textContent = '@page { size: A4 landscape; margin: 0 }'
    document.head.appendChild(style)
    return () => style.remove()
  }, [])
  const bg = { ok: '#dcfce7', redo: '#fef3c7', none: '#eef0f3', na: '#fff' }
  return createPortal(
    <div id="print-portal" className="fixed inset-0 z-50 overflow-auto bg-black/60 p-3 sm:p-6">
      <div className="no-print mx-auto mb-3 flex max-w-[297mm] items-center justify-end gap-2 rounded-lg bg-white p-2">
        <Button size="sm" variant="accent" onClick={() => window.print()}>
          <Printer /> Print / Save as PDF
        </Button>
        <Button size="sm" variant="outline" onClick={onClose}>
          <X /> ปิด
        </Button>
      </div>
      <div className="print-paper mx-auto box-border bg-white p-[9mm] text-[11px] text-black shadow-xl" style={{ width: '297mm', minHeight: '210mm', fontFamily: 'var(--font-body)' }}>
        <div className="flex items-end justify-between border-b-2 border-[#253668] pb-2">
          <div>
            <div className="font-heading text-lg font-semibold text-[#253668]">SOP Compliance Report</div>
            <div>Away Bangkok Riverside Kene · {scopeLabel}</div>
          </div>
          <div className="text-right">ออกรายงาน {fmtDMYHM(new Date())}</div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {summary.map((d) => (
            <div key={d.dept} className="min-w-[120px] rounded border px-3 py-1.5">
              <div className="text-[10px] text-gray-600">{d.dept}</div>
              <div className="font-heading text-base font-semibold text-[#253668]">{d.pct}%</div>
              <div className="text-[10px] text-gray-600">
                {d.passedPeople}/{d.people} คน
              </div>
            </div>
          ))}
        </div>
        <table className="mt-3 w-full border-collapse">
          <thead>
            <tr className="bg-[#253668] text-white">
              {['พนักงาน', 'แผนก', 'Onboarding ครบกำหนด', ...courses, 'ผ่านรวม'].map((h) => (
                <th key={h} className="border border-gray-300 px-1.5 py-1 text-left font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td className="border border-gray-300 px-1.5 py-1">
                  {r.name}
                  <div className="text-[9px] text-gray-500">{r.position}</div>
                </td>
                <td className="border border-gray-300 px-1.5 py-1">{r.department}</td>
                <td className="border border-gray-300 px-1.5 py-1" style={r.overdue ? { color: '#b91c1c', fontWeight: 600 } : undefined}>
                  {r.due}
                  {r.overdue && ' (เกิน)'}
                </td>
                {r.cells.map((c, k) => (
                  <td key={k} className="border border-gray-300 px-1.5 py-1" style={{ background: bg[c.kind] }}>
                    {c.text}
                  </td>
                ))}
                <td className="border border-gray-300 px-1.5 py-1 font-semibold">
                  {r.passed}/{r.total}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-2 text-[10px] text-gray-600">✓ ผ่านเวอร์ชันล่าสุด · ↻ ค้างเวอร์ชันเก่า · ⏳ ยังไม่เรียน · — ไม่เกี่ยวข้อง</div>
      </div>
    </div>,
    document.body,
  )
}
