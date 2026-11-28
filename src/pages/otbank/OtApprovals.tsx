import { useCallback, useEffect, useState } from 'react'
import { Check, X } from 'lucide-react'
import { toast } from 'sonner'

import LineFlexPreview from '@/components/LineFlexPreview'
import type { LinePreviewData } from '@/components/LineFlexPreview'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { useAuth } from '@/context/AuthContext'
import { fmtDate } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { OT_SELECT } from '@/lib/useOtBank'
import type { OtRow } from '@/lib/useOtBank'
import { departmentScope } from '@/types'
import { otBalance, toWorkDays } from '@/utils/otBank'

const sign = (n: number) => (n > 0 ? `+${n}` : `${n}`)

/** Approval queue for OT Bank earn / redeem requests (Manager and above, own department). */
export default function OtApprovals() {
  const { user } = useAuth()
  const [queue, setQueue] = useState<OtRow[]>([])
  const [preview, setPreview] = useState<LinePreviewData | null>(null)

  const load = useCallback(async () => {
    if (!user) return
    const { data } = await supabase.from('ot_bank_entries').select(OT_SELECT).eq('status', 'pending').order('created_at')
    let rows = (data as OtRow[]) ?? []
    if (user.role === 3) rows = rows.filter((r) => departmentScope(user.department).includes(r.employee?.department ?? ''))
    setQueue(rows.filter((r) => r.employee_id !== user.id))
  }, [user])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  async function decide(r: OtRow, status: 'approved' | 'rejected') {
    if (!user) return
    if (status === 'approved' && r.entry_type === 'redeem') {
      const { data } = await supabase.from('ot_bank_entries').select('entry_type, status, credited_hours').eq('employee_id', r.employee_id)
      const b = otBalance((data as OtRow[]) ?? [])
      if (-Number(r.credited_hours) > b.balance) return void toast.error('ยอดคงเหลือของพนักงานไม่พอ', { description: `คงเหลือ ${b.balance} ชม.` })
    }
    const { error } = await supabase.from('ot_bank_entries').update({ status, approver_id: user.id, decided_at: new Date().toISOString() }).eq('id', r.id)
    if (error) return void toast.error('บันทึกไม่สำเร็จ', { description: error.message })
    toast.success(status === 'approved' ? 'อนุมัติแล้ว' : 'ไม่อนุมัติแล้ว')
    const { data: all } = await supabase.from('ot_bank_entries').select('entry_type, status, credited_hours').eq('employee_id', r.employee_id)
    const nb = otBalance((all as OtRow[]) ?? [])
    const earn = r.entry_type === 'earn'
    setPreview({
      to: `LINE ของ ${r.employee?.full_name ?? 'พนักงาน'}`,
      title: status === 'approved' ? '✅ OT Bank อนุมัติแล้ว' : '❌ OT Bank ไม่ได้รับอนุมัติ',
      rows: [
        { label: 'พนักงาน', value: r.employee?.full_name ?? '-' },
        { label: 'รายการ', value: `${earn ? 'ฝาก OT' : 'ใช้ OT'} ${r.real_hours} ชม. → ${sign(Number(r.credited_hours))} ชม.` },
        { label: 'วันที่', value: fmtDate(r.work_date) },
        { label: 'ผู้อนุมัติ', value: user.name },
        { label: 'ยอดคงเหลือใหม่', value: `${nb.balance} ชม. (${toWorkDays(nb.balance)} วัน)` },
      ],
      button: 'เปิด OT Bank',
    })
    load()
  }

  return (
    <div className="grid gap-4 lg:grid-cols-5">
      <div className="space-y-3 lg:col-span-3">
        {queue.map((r) => {
          const earn = r.entry_type === 'earn'
          return (
            <Card key={r.id} className={earn ? 'border-l-4 border-l-emerald-600' : 'border-l-4 border-l-red-600'}>
              <CardContent className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <b>{r.employee?.full_name}</b>
                    <span className="text-xs text-muted-foreground">{r.employee?.department}</span>
                    <Badge variant={earn ? 'success' : 'destructive'}>{earn ? 'ฝาก OT (Earn)' : 'ใช้ OT (Redeem)'}</Badge>
                  </p>
                  <p className="text-sm">
                    {fmtDate(r.work_date)} · {r.full_day ? 'หยุดเต็มวัน' : `${r.start_time?.slice(0, 5)}–${r.end_time?.slice(0, 5)}`}
                  </p>
                  <p className="text-xs text-muted-foreground">{r.reason ?? '-'}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-muted-foreground">{earn ? `ทำจริง ${r.real_hours} ชม. × 1.5` : `ใช้จริง ${r.real_hours} ชม.`}</p>
                  <p className={`font-heading text-xl font-semibold ${earn ? 'text-emerald-700' : 'text-red-700'}`}>{sign(Number(r.credited_hours))} ชม.</p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" className="min-h-11" onClick={() => decide(r, 'rejected')}>
                    <X /> Reject
                  </Button>
                  <Button size="sm" className="min-h-11" onClick={() => decide(r, 'approved')}>
                    <Check /> Approve
                  </Button>
                </div>
              </CardContent>
            </Card>
          )
        })}
        {queue.length === 0 && <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">ไม่มีรายการ OT Bank รออนุมัติ</p>}
      </div>
      <div className="lg:col-span-2">
        {preview ? (
          <LineFlexPreview data={preview} onClose={() => setPreview(null)} />
        ) : (
          <div className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">เมื่ออนุมัติหรือไม่อนุมัติ ระบบจะแสดงตัวอย่างข้อความ LINE ถึงพนักงานที่นี่ (จำลอง ยังไม่ส่งจริง)</div>
        )}
      </div>
    </div>
  )
}
