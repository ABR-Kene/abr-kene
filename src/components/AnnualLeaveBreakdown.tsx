import { fmtDate } from '@/lib/format'
import type { AnnualBalance } from '@/utils/leaveCalculator'

/** Explains where the annual-leave number comes from, service year by service year. */
export default function AnnualLeaveBreakdown({ balance }: { balance: AnnualBalance }) {
  if (balance.status !== 'ok') return null
  const b = balance
  return (
    <div className="mt-3 space-y-2 rounded-lg bg-muted/50 p-3 text-xs">
      <p className="font-medium text-foreground">วิธีคำนวณ: สะสมรายวันตามปีอายุงาน (เรต × วันที่ผ่านไป ÷ วันในรอบปี) ปัดลงทีละ 0.5 วัน</p>
      <ul className="space-y-1">
        {b.rows.map((r, i) => (
          <li key={r.year} className="flex flex-wrap justify-between gap-x-3">
            <span>
              ปีที่ {r.year} ({fmtDate(r.from)} – {fmtDate(r.to)}) <span className="text-muted-foreground">เรต {r.rate} วัน/ปี{i === b.rows.length - 1 ? ` · ผ่านไป ${b.elapsedDays}/${b.yearDays} วัน` : ''}</span>
            </span>
            <span className="font-medium">+{r.earned} วัน</span>
          </li>
        ))}
        {b.forfeited > 0 && (
          <li className="flex justify-between text-amber-700">
            <span>เกินเพดานทบข้ามปี (ตัดทิ้ง)</span>
            <span className="font-medium">−{b.forfeited} วัน</span>
          </li>
        )}
        <li className="flex justify-between border-t pt-1">
          <span>รวมสะสมถึงวันนี้ (Accrued)</span>
          <span className="font-medium">{b.totalAccrued} วัน</span>
        </li>
        <li className="flex justify-between">
          <span>ใช้ไปแล้ว (อนุมัติแล้ว)</span>
          <span className="font-medium">−{b.usedDays} วัน</span>
        </li>
        <li className="flex justify-between border-t pt-1 text-sm font-semibold text-primary">
          <span>คงเหลือที่ใช้ได้จริง</span>
          <span>{b.availableDays} วัน</span>
        </li>
        <li className="flex justify-between text-amber-700">
          <span>รออนุมัติ (ยังไม่หัก)</span>
          <span className="font-medium">{b.pendingDays} วัน</span>
        </li>
      </ul>
    </div>
  )
}
