import { fmtDate } from '@/lib/format'
import type { AnnualLeaveState } from '@/lib/leaveCalc'

/** Explains where the annual-leave number comes from, year by year. */
export default function AnnualLeaveBreakdown({ state, used }: { state: AnnualLeaveState; used: number }) {
  if (state.status !== 'ok') return null
  const remaining = Math.max(0, state.accrued - used)
  return (
    <div className="mt-3 space-y-2 rounded-lg bg-muted/50 p-3 text-xs">
      <p className="font-medium text-foreground">
        วิธีคำนวณ ({state.method === 'monthly' ? 'สะสมรายเดือน: ครบทุก 1 เดือน ได้ 1/12 ของสิทธิ์ทั้งปี' : 'สะสมรายวัน: สิทธิ์ทั้งปี × วันที่ผ่านไป ÷ วันในรอบปี'})
      </p>
      <ul className="space-y-1">
        {state.rows.map((r) => (
          <li key={r.year} className="flex flex-wrap justify-between gap-x-3">
            <span>
              ปีที่ {r.year} ({fmtDate(r.from)} – {fmtDate(r.to)}) <span className="text-muted-foreground">{r.note}</span>
            </span>
            <span className="font-medium">+{r.earned} วัน</span>
          </li>
        ))}
        <li className="flex justify-between border-t pt-1">
          <span>รวมสะสมถึงวันนี้ (Accrued)</span>
          <span className="font-medium">{state.accrued} วัน</span>
        </li>
        <li className="flex justify-between">
          <span>ใช้ไปแล้ว (รวมที่รออนุมัติ)</span>
          <span className="font-medium">−{used} วัน</span>
        </li>
        <li className="flex justify-between border-t pt-1 text-sm font-semibold text-primary">
          <span>คงเหลือใช้ได้</span>
          <span>{remaining} วัน</span>
        </li>
      </ul>
      <p className="text-muted-foreground">
        สิทธิ์ทั้งปี {state.fullYearDays} วัน · รอบปีปัจจุบันเริ่ม {fmtDate(state.yearStart)} วันที่ผ่านไป {state.elapsedDays}/{state.yearDays} วัน · วันที่ไม่ได้ใช้ยกไปรอบถัดไป
      </p>
    </div>
  )
}
