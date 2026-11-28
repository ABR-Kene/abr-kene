import { useState } from 'react'
import { toast } from 'sonner'

import PageHeader from '@/components/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/context/AuthContext'
import { fmtDate, isoDate } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { useOtBank } from '@/lib/useOtBank'
import { HOURS_PER_DAY, earnCredit, hoursBetweenTimes, redeemDebit, toWorkDays, validateRedeem } from '@/utils/otBank'

const STATUS = {
  pending: { label: 'Pending', variant: 'warning' },
  approved: { label: 'Approved', variant: 'success' },
  rejected: { label: 'Rejected', variant: 'destructive' },
  cancelled: { label: 'Cancelled', variant: 'outline' },
} as const

const sign = (n: number) => (n > 0 ? `+${n}` : `${n}`)

export default function OtBank({ defaultTab = 'request' }: { defaultTab?: 'request' | 'ledger' }) {
  const { user } = useAuth()
  const ot = useOtBank(user?.id)
  const [tab, setTab] = useState<'request' | 'ledger'>(defaultTab)

  // earn
  const [eDate, setEDate] = useState(isoDate())
  const [eStart, setEStart] = useState('17:00')
  const [eEnd, setEEnd] = useState('19:00')
  const [eReason, setEReason] = useState('')
  // redeem
  const [rDate, setRDate] = useState(isoDate())
  const [rMode, setRMode] = useState<'hours' | 'full'>('hours')
  const [rStart, setRStart] = useState('15:30')
  const [rEnd, setREnd] = useState('17:00')
  const [rReason, setRReason] = useState('')
  const [saving, setSaving] = useState(false)

  if (!user) return null
  if (ot.loading) return <p className="py-10 text-center text-sm text-muted-foreground">กำลังโหลด…</p>
  if (!ot.allowed) {
    return (
      <div>
        <PageHeader title="OT Bank" />
        <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">บัญชีของคุณยังไม่ได้รับสิทธิ์เก็บ OT (OT Bank) กรุณาติดต่อฝ่ายบุคคลหากต้องการเปิดใช้งาน</p>
      </div>
    )
  }

  const b = ot.balance
  const eReal = hoursBetweenTimes(eStart, eEnd)
  const eNet = earnCredit(eReal)
  const rReal = rMode === 'full' ? HOURS_PER_DAY : hoursBetweenTimes(rStart, rEnd)
  const rErr = validateRedeem(rReal, b)

  async function insert(row: Record<string, unknown>, ok: string) {
    if (!user) return
    setSaving(true)
    const { error } = await supabase.from('ot_bank_entries').insert({ employee_id: user.id, ...row })
    setSaving(false)
    if (error) return void toast.error('ยื่นคำขอไม่สำเร็จ', { description: error.message })
    toast.success(ok)
    ot.reload()
    return true
  }

  async function submitEarn(e: React.FormEvent) {
    e.preventDefault()
    if (eReal <= 0) return void toast.error('เวลาเริ่มและเวลาจบต้องไม่เท่ากัน')
    if (!eReason.trim()) return void toast.error('กรุณาระบุเหตุผล / งานที่ทำ')
    if (await insert({ entry_type: 'earn', work_date: eDate, start_time: eStart, end_time: eEnd, real_hours: eReal, credited_hours: eNet, reason: eReason.trim() }, 'ยื่นขอเก็บ OT แล้ว')) setEReason('')
  }

  async function submitRedeem(e: React.FormEvent) {
    e.preventDefault()
    if (rErr) return void toast.error(rErr)
    if (
      await insert(
        {
          entry_type: 'redeem',
          work_date: rDate,
          full_day: rMode === 'full',
          start_time: rMode === 'full' ? null : rStart,
          end_time: rMode === 'full' ? null : rEnd,
          real_hours: rReal,
          credited_hours: redeemDebit(rReal),
          reason: rReason.trim() || null,
        },
        'ยื่นขอใช้ชั่วโมง OT แล้ว',
      )
    )
      setRReason('')
  }

  return (
    <div>
      <PageHeader
        title="OT Bank"
        description="สะสมชั่วโมง OT (×1.5) แล้วนำมาใช้เป็นเวลาหยุดชดเชย"
        actions={
          <div className="flex items-baseline gap-4 text-sm text-muted-foreground">
            <span>
              คงเหลือ <b className="font-heading text-xl text-primary">{b.balance} ชม.</b> ({toWorkDays(b.balance)} วัน)
            </span>
            <span>
              รออนุมัติ <b className="text-amber-700">{sign(b.pendingEarn)}</b>
              {b.pendingRedeem > 0 && <b className="ml-1 text-destructive">−{b.pendingRedeem}</b>}
            </span>
          </div>
        }
      />

      <div className="mb-4 inline-flex rounded-lg border bg-card p-1" role="tablist">
        {(
          [
            ['request', 'ยื่นคำขอ'],
            ['ledger', 'สมุดบัญชี (OT Ledger)'],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={tab === k}
            type="button"
            onClick={() => setTab(k)}
            className={cn('min-h-10 rounded-md px-4 text-sm font-medium', tab === k ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground')}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'request' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="border-t-4 border-t-emerald-600">
            <CardHeader>
              <CardTitle className="text-base">ขอเก็บชั่วโมง OT (Earn)</CardTitle>
              <p className="text-xs text-muted-foreground">ฝากชั่วโมงที่ทำจริง ระบบคูณ 1.5 ให้อัตโนมัติ</p>
            </CardHeader>
            <CardContent>
              <form onSubmit={submitEarn} className="space-y-3">
                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="e-date">วันที่</Label>
                    <Input id="e-date" type="date" value={eDate} max={isoDate()} onChange={(e) => setEDate(e.target.value)} required />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="e-start">เริ่ม</Label>
                    <Input id="e-start" type="time" value={eStart} onChange={(e) => setEStart(e.target.value)} required />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="e-end">จบ</Label>
                    <Input id="e-end" type="time" value={eEnd} onChange={(e) => setEEnd(e.target.value)} required />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5">
                  <span className="text-sm">
                    ทำจริง <b>{eReal} ชม.</b> × 1.5 → ได้รับ
                  </span>
                  <span className="font-heading text-xl font-semibold text-emerald-800">+{eNet} ชม. สะสม</span>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="e-reason">เหตุผล / งานที่ทำ</Label>
                  <Textarea id="e-reason" value={eReason} onChange={(e) => setEReason(e.target.value)} placeholder="เช่น เก็บผ้าห้องพักเพิ่มหลังงานเลี้ยง" />
                </div>
                <Button type="submit" className="h-12 w-full" disabled={saving || eReal <= 0}>
                  ยื่นขอเก็บ OT
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="border-t-4 border-t-red-600">
            <CardHeader>
              <CardTitle className="text-base">ขอใช้ชั่วโมง OT ชดเชย (Redeem)</CardTitle>
              <p className="text-xs text-muted-foreground">หักตามเวลาจริงที่ขอ · ใช้ได้ไม่เกิน {b.redeemable} ชม.</p>
            </CardHeader>
            <CardContent>
              <form onSubmit={submitRedeem} className="space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="r-date">วันที่ต้องการใช้</Label>
                  <Input id="r-date" type="date" value={rDate} min={isoDate()} onChange={(e) => setRDate(e.target.value)} required />
                </div>
                <fieldset className="grid grid-cols-2 gap-2">
                  <legend className="mb-1 text-sm font-medium">รูปแบบ</legend>
                  {(
                    [
                      ['hours', 'ระบุช่วงเวลา / ชั่วโมง'],
                      ['full', `หยุดเต็มวัน (${HOURS_PER_DAY} ชม.)`],
                    ] as const
                  ).map(([k, label]) => (
                    <label key={k} className={cn('flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm', rMode === k ? 'border-primary bg-primary/5' : 'bg-card')}>
                      <input type="radio" name="rmode" className="accent-[#253668]" checked={rMode === k} onChange={() => setRMode(k)} />
                      {label}
                    </label>
                  ))}
                </fieldset>
                {rMode === 'hours' && (
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="r-start">เวลาเริ่ม</Label>
                      <Input id="r-start" type="time" value={rStart} onChange={(e) => setRStart(e.target.value)} required />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="r-end">เวลาจบ</Label>
                      <Input id="r-end" type="time" value={rEnd} onChange={(e) => setREnd(e.target.value)} required />
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5">
                  <span className="text-sm">
                    ใช้เวลาจริง <b>{rReal} ชม.</b> → หักจากยอด
                  </span>
                  <span className="font-heading text-xl font-semibold text-red-700">−{rReal} ชม.</span>
                </div>
                {rErr ? (
                  <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
                    {rErr}
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    คงเหลือหลังอนุมัติ: <b className="text-primary">{Math.round((b.redeemable - rReal) * 100) / 100} ชม.</b>
                  </p>
                )}
                <div className="space-y-1.5">
                  <Label htmlFor="r-reason">เหตุผล (ไม่บังคับ)</Label>
                  <Textarea id="r-reason" value={rReason} onChange={(e) => setRReason(e.target.value)} />
                </div>
                <Button type="submit" variant="accent" className="h-12 w-full" disabled={saving || !!rErr}>
                  ยื่นขอใช้ชั่วโมง OT
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card className="py-2">
          <CardContent className="overflow-x-auto">
            <Table className="min-w-[760px]">
              <TableHeader>
                <TableRow>
                  <TableHead>วันที่</TableHead>
                  <TableHead>ประเภท</TableHead>
                  <TableHead className="text-right">ชั่วโมงจริง</TableHead>
                  <TableHead className="text-right">ชั่วโมงสุทธิ</TableHead>
                  <TableHead>สถานะ</TableHead>
                  <TableHead>ผู้อนุมัติ</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ot.entries.map((r) => {
                  const earn = r.entry_type === 'earn'
                  return (
                    <TableRow key={r.id}>
                      <TableCell>{fmtDate(r.work_date)}</TableCell>
                      <TableCell>
                        <b className={earn ? 'text-emerald-700' : 'text-red-700'}>{earn ? '+ ฝาก (Earn)' : '− เบิก (Redeem)'}</b>
                        <p className="text-xs text-muted-foreground">{r.full_day ? 'หยุดเต็มวัน · ' : ''}{r.reason ?? ''}</p>
                      </TableCell>
                      <TableCell className="text-right">{Number(r.real_hours)} ชม.</TableCell>
                      <TableCell className={cn('text-right font-heading font-semibold', earn ? 'text-emerald-700' : 'text-red-700')}>{sign(Number(r.credited_hours))}</TableCell>
                      <TableCell>
                        <Badge variant={STATUS[r.status].variant}>{STATUS[r.status].label}</Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{r.approver?.full_name ?? '—'}</TableCell>
                    </TableRow>
                  )
                })}
                {ot.entries.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                      ยังไม่มีรายการ
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
            <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">
              ยอดคงเหลือ = ผลรวมชั่วโมงสุทธิของรายการที่อนุมัติแล้วเท่านั้น = <b className="text-primary">{b.balance} ชม.</b> ({toWorkDays(b.balance)} วัน)
            </p>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
