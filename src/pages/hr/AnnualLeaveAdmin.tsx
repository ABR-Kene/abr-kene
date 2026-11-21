import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Save } from 'lucide-react'

import PageHeader from '@/components/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAuth } from '@/context/AuthContext'
import { fmtDate, isoDate } from '@/lib/format'
import { annualLeaveState } from '@/lib/leaveCalc'
import type { AccrualMethod } from '@/lib/leaveCalc'
import { fetchAccrualMethod } from '@/lib/useAnnualLeave'
import { supabase } from '@/lib/supabase'

interface Row {
  id: string
  full_name: string
  department: string
  start_date: string | null
  annual_leave_days: number | null
  used: number
}

/** HR sets each person's start date and full-year annual-leave days; usable days are pro-rated to today. */
export default function AnnualLeaveAdmin() {
  const { user } = useAuth()
  const [rows, setRows] = useState<Row[]>([])
  const [edits, setEdits] = useState<Record<string, { start_date: string; days: string }>>({})
  const today = isoDate()
  const [method, setMethod] = useState<AccrualMethod>('monthly')
  const canEdit = !!user && (user.role <= 2 || user.department === 'Human Resource')

  const load = useCallback(async () => {
    const [p, l, m] = await Promise.all([
      supabase.from('profiles').select('id, full_name, department, start_date, annual_leave_days').order('department').order('full_name'),
      supabase
        .from('leave_requests')
        .select('employee_id, days')
        .eq('leave_type', 'annual')
        .in('status', ['approved', 'pending']),
      fetchAccrualMethod(),
    ])
    setMethod(m)
    const used: Record<string, number> = {}
    for (const r of (l.data as { employee_id: string; days: number }[]) ?? []) used[r.employee_id] = (used[r.employee_id] ?? 0) + Number(r.days)
    setRows(((p.data as Omit<Row, 'used'>[]) ?? []).map((r) => ({ ...r, used: used[r.id] ?? 0 })))
  }, [today])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  async function save(r: Row) {
    const e = edits[r.id]
    if (!e) return
    const days = e.days === '' ? null : Number(e.days)
    if (days !== null && (Number.isNaN(days) || days < 0 || days > 60)) return void toast.error('จำนวนวันไม่ถูกต้อง')
    const { error } = await supabase
      .from('profiles')
      .update({ start_date: e.start_date || null, annual_leave_days: days })
      .eq('id', r.id)
    if (error) return void toast.error('บันทึกไม่สำเร็จ', { description: error.message })
    toast.success(`บันทึกสิทธิ์ของ ${r.full_name} แล้ว`)
    setEdits((m) => {
      const { [r.id]: _omit, ...rest } = m
      void _omit
      return rest
    })
    load()
  }

  return (
    <div>
      <PageHeader
        title="สิทธิ์ลาพักร้อน"
        description="HR กำหนดวันเริ่มงานและจำนวนวันลาพักร้อนทั้งปี ระบบคำนวณวันที่ใช้ได้ตามสัดส่วน ณ ปัจจุบัน และเปิดให้ใช้เมื่อทำงานครบ 1 ปี"
      />
      <Card className="py-2">
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>พนักงาน</TableHead>
                <TableHead>วันเริ่มงาน</TableHead>
                <TableHead>สิทธิ์ทั้งปี (วัน)</TableHead>
                <TableHead>ใช้ได้ตั้งแต่</TableHead>
                <TableHead>สะสมถึงวันนี้</TableHead>
                <TableHead>ใช้ไปแล้ว</TableHead>
                <TableHead>คงเหลือ</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const e = edits[r.id]
                const startVal = e ? e.start_date : (r.start_date ?? '')
                const daysVal = e ? e.days : (r.annual_leave_days?.toString() ?? '')
                const st = annualLeaveState(r.start_date, r.annual_leave_days === null ? null : Number(r.annual_leave_days), today, method)
                return (
                  <TableRow key={r.id}>
                    <TableCell>
                      <p className="font-medium">{r.full_name}</p>
                      <p className="text-xs text-muted-foreground">{r.department}</p>
                    </TableCell>
                    <TableCell>
                      <Input
                        type="date"
                        className="w-40"
                        disabled={!canEdit}
                        value={startVal}
                        onChange={(ev) => setEdits((m) => ({ ...m, [r.id]: { start_date: ev.target.value, days: daysVal } }))}
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        step="0.5"
                        min="0"
                        className="w-24"
                        disabled={!canEdit}
                        value={daysVal}
                        onChange={(ev) => setEdits((m) => ({ ...m, [r.id]: { start_date: startVal, days: ev.target.value } }))}
                      />
                    </TableCell>
                    <TableCell>{st.status === 'missing' ? <Badge variant="outline">ยังไม่กรอก</Badge> : fmtDate(st.eligibleFrom)}</TableCell>
                    <TableCell>
                      {st.status === 'ok' ? `${st.accrued} วัน` : st.status === 'not_yet' ? <Badge variant="warning">ยังไม่ครบ 1 ปี</Badge> : '-'}
                    </TableCell>
                    <TableCell>{r.used} วัน</TableCell>
                    <TableCell className="font-medium">{st.status === 'ok' ? `${Math.max(0, st.accrued - r.used)} วัน` : '-'}</TableCell>
                    <TableCell>
                      {e && (
                        <Button size="sm" onClick={() => save(r)}>
                          <Save /> บันทึก
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <p className="mt-3 text-xs text-muted-foreground">
        วิธีคำนวณปัจจุบัน: {method === 'monthly' ? 'สะสมรายเดือน (ครบทุก 1 เดือน ได้ 1/12 ของสิทธิ์ทั้งปี)' : 'สะสมรายวัน (สิทธิ์ทั้งปี × วันที่ผ่านไป ÷ วันในรอบปี)'} นับตามรอบปีที่เริ่มทุกวันครบรอบวันเริ่มงาน ปัดลงเป็นครึ่งวัน วันที่ไม่ได้ใช้ยกไปรอบถัดไป ใช้ได้เมื่อทำงานครบ 1 ปี (Admin เปลี่ยนวิธีคำนวณได้ที่เมนูตั้งค่าระบบ)
      </p>
    </div>
  )
}
