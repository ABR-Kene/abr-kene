import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Check, FileText, Paperclip, Send, X } from 'lucide-react'

import LineFlexPreview from '@/components/LineFlexPreview'
import type { LinePreviewData } from '@/components/LineFlexPreview'
import PageHeader from '@/components/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/context/AuthContext'
import { LEAVE_TYPES, SICK_CERT_AFTER_DAYS, leaveLabel } from '@/data/hr'
import { consecutiveSickDays } from '@/lib/leaveCalc'
import { fmtDate, isoDate } from '@/lib/format'
import { useAnnualLeave } from '@/lib/useAnnualLeave'
import { DAY_PART_LABEL, requestDays } from '@/utils/leaveCalculator'
import type { DayPart } from '@/utils/leaveCalculator'
import { departmentScope } from '@/types'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import OtApprovals from '@/pages/otbank/OtApprovals'
import ScheduleRequests, { ScheduleApprovals } from './ScheduleRequests'
import type { FileAsset, LeaveRequest, LeaveStatus, LeaveType } from '@/types/db'

const STATUS_BADGE: Record<LeaveStatus, { label: string; variant: 'warning' | 'success' | 'destructive' | 'outline' }> = {
  pending: { label: 'รออนุมัติ', variant: 'warning' },
  approved: { label: 'อนุมัติแล้ว', variant: 'success' },
  rejected: { label: 'ไม่อนุมัติ', variant: 'destructive' },
  cancelled: { label: 'ยกเลิก', variant: 'outline' },
}

const MAX_CERT_BYTES = 10 * 1024 * 1024

async function openCertificate(asset: FileAsset) {
  const { data, error } = await supabase.storage.from('files').createSignedUrl(asset.file_path, 120)
  if (error || !data) return void toast.error('เปิดเอกสารไม่สำเร็จ', { description: error?.message })
  window.open(data.signedUrl, '_blank', 'noopener')
}

const SELECT_WITH_EMPLOYEE = '*, employee:profiles!employee_id(full_name, department)'

export default function Leave({ defaultTab = 'request' }: { defaultTab?: 'request' | 'approve' | 'schedule' | 'ot' }) {
  const { user } = useAuth()
  const canApprove = !!user && user.role <= 3
  const [tab, setTab] = useState<'request' | 'approve' | 'schedule' | 'ot'>(canApprove ? defaultTab : 'request')

  const annual = useAnnualLeave(user?.id)
  const [mine, setMine] = useState<LeaveRequest[]>([])
  const [queue, setQueue] = useState<LeaveRequest[]>([])
  const [preview, setPreview] = useState<LinePreviewData | null>(null)

  const [type, setType] = useState<LeaveType>('annual')
  const [start, setStart] = useState(isoDate())
  const [end, setEnd] = useState(isoDate())
  const [dayPart, setDayPart] = useState<DayPart>('full')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [certFile, setCertFile] = useState<File | null>(null)
  const [certs, setCerts] = useState<Record<string, FileAsset>>({})

  const load = useCallback(async () => {
    if (!user) return
    const m = await supabase
      .from('leave_requests')
      .select('*')
      .eq('employee_id', user.id)
      .order('created_at', { ascending: false })
    setMine((m.data as LeaveRequest[]) ?? [])
    const mineIds = ((m.data as LeaveRequest[]) ?? []).map((r) => r.id)

    if (user.role <= 3) {
      const q = await supabase
        .from('leave_requests')
        .select(SELECT_WITH_EMPLOYEE)
        .eq('status', 'pending')
        .order('created_at')
      let rows = (q.data as LeaveRequest[]) ?? []
      // Executives/Admin see everyone; managers see their own department.
      if (user.role === 3) rows = rows.filter((r) => departmentScope(user.department).includes(r.employee?.department ?? ''))
      const qRows = rows.filter((r) => r.employee_id !== user.id)
      setQueue(qRows)
      mineIds.push(...qRows.map((r) => r.id))
    }
    // Medical certificates attached to these leave requests.
    if (mineIds.length) {
      const a = await supabase.from('file_assets').select('*').eq('ref_table', 'leave_requests').in('ref_id', mineIds)
      const map: Record<string, FileAsset> = {}
      for (const f of (a.data as FileAsset[]) ?? []) if (f.ref_id) map[f.ref_id] = f
      setCerts(map)
    }
  }, [user])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  if (!user) return null
  const days = requestDays(start, end, dayPart)
  const sickChain =
    type === 'sick' && days > 0
      ? consecutiveSickDays(
          start,
          end,
          mine.filter((r) => r.leave_type === 'sick' && (r.status === 'pending' || r.status === 'approved')),
        )
      : 0
  const needCert = type === 'sick' && sickChain > SICK_CERT_AFTER_DAYS

  const overQuota = type === 'annual' && annual.balance.status === 'ok' && days > annual.balance.requestableDays

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!user || days <= 0) {
      toast.error('วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่มลา')
      return
    }
    if (type === 'annual') {
      if (annual.balance.status !== 'ok') {
        toast.error('ยังใช้สิทธิ์ลาพักร้อนไม่ได้', { description: annual.balance.message })
        return
      }
      if (days > annual.balance.requestableDays) {
        toast.error('วันลาพักร้อนไม่พอ', { description: `ขอได้ไม่เกิน ${annual.balance.requestableDays} วัน (คงเหลือ ${annual.balance.availableDays} หักรออนุมัติ ${annual.balance.pendingDays})` })
        return
      }
    }
    if (needCert && !certFile) {
      toast.error('ต้องแนบใบรับรองแพทย์', { description: `ลาป่วยติดต่อกัน ${sickChain} วัน (เกิน ${SICK_CERT_AFTER_DAYS} วัน)` })
      return
    }
    if (certFile && certFile.size > MAX_CERT_BYTES) {
      toast.error('ไฟล์ใหญ่เกิน 10 MB')
      return
    }
    setSaving(true)
    const leaveId = crypto.randomUUID()
    let certPath: string | null = null
    if (certFile) {
      const ext = (certFile.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '')
      certPath = `medical/${user.id}/${crypto.randomUUID()}.${ext}`
      const up = await supabase.storage.from('files').upload(certPath, certFile, { contentType: certFile.type || undefined })
      if (up.error) {
        setSaving(false)
        toast.error('อัปโหลดใบรับรองแพทย์ไม่สำเร็จ', { description: up.error.message })
        return
      }
    }
    const { error } = await supabase.from('leave_requests').insert({
      id: leaveId,
      employee_id: user.id,
      leave_type: type,
      start_date: start,
      end_date: end,
      days,
      day_part: dayPart,
      reason: reason.trim() || null,
    })
    if (!error && certFile && certPath) {
      const meta = await supabase.from('file_assets').insert({
        bucket: 'files',
        file_path: certPath,
        original_name: certFile.name,
        mime_type: certFile.type || null,
        size_bytes: certFile.size,
        ref_table: 'leave_requests',
        ref_id: leaveId,
        uploaded_by: user.id,
      })
      if (meta.error) {
        await supabase.from('leave_requests').delete().eq('id', leaveId)
        await supabase.storage.from('files').remove([certPath])
        setSaving(false)
        toast.error('บันทึกไฟล์ใบรับรองแพทย์ไม่สำเร็จ', { description: meta.error.message })
        return
      }
    }
    setSaving(false)
    if (error) {
      if (certPath) await supabase.storage.from('files').remove([certPath])
      toast.error('ยื่นใบลาไม่สำเร็จ', { description: error.message })
      return
    }
    setCertFile(null)
    toast.success('ยื่นใบลาเรียบร้อย')
    annual.reload()
    setPreview({
      to: `LINE ของหัวหน้าแผนก ${user.department}`,
      title: '📝 มีใบลารออนุมัติ',
      rows: [
        { label: 'พนักงาน', value: user.name },
        { label: 'ประเภท', value: leaveLabel(type) },
        { label: 'วันที่', value: `${fmtDate(start)} - ${fmtDate(end)} (${days} วัน)` },
        { label: 'เหตุผล', value: reason.trim() || '-' },
        ...(certPath ? [{ label: 'เอกสาร', value: 'แนบใบรับรองแพทย์แล้ว' }] : []),
      ],
      button: 'เปิดเพื่อพิจารณา',
    })
    setReason('')
    load()
  }

  async function decide(row: LeaveRequest, status: 'approved' | 'rejected') {
    if (!user) return
    const { error } = await supabase
      .from('leave_requests')
      .update({ status, approver_id: user.id, decided_at: new Date().toISOString() })
      .eq('id', row.id)
    if (error) {
      toast.error('บันทึกไม่สำเร็จ', { description: error.message })
      return
    }
    toast.success(status === 'approved' ? 'อนุมัติแล้ว' : 'ไม่อนุมัติแล้ว')
    setPreview({
      to: `LINE ของ ${row.employee?.full_name ?? 'พนักงาน'}`,
      title: status === 'approved' ? '✅ ใบลาได้รับอนุมัติ' : '❌ ใบลาไม่ได้รับอนุมัติ',
      rows: [
        { label: 'ประเภท', value: leaveLabel(row.leave_type) },
        { label: 'วันที่', value: `${fmtDate(row.start_date)} - ${fmtDate(row.end_date)}` },
        { label: 'โดย', value: user.name },
      ],
    })
    load()
  }

  return (
    <div>
      <PageHeader title="การลางาน" description="ยื่นใบลาและติดตามสถานะการอนุมัติ" />

      {(
        <div className="mb-4 inline-flex max-w-full overflow-x-auto rounded-lg border bg-card p-1">
          {(
            [
              ['request', 'ยื่นใบลา'],
              ['schedule', 'ปรับวันหยุด/เวลา'],
              ...(canApprove ? ([['approve', `รออนุมัติ (${queue.length})`], ['ot', 'OT Bank (เก็บ/ใช้ OT)']] as const) : []),
            ] as readonly (readonly ['request' | 'approve' | 'schedule' | 'ot', string])[]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={cn(
                'rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
                tab === key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {tab === 'schedule' && <ScheduleRequests />}
      {tab === 'ot' && <OtApprovals />}
      {tab !== 'schedule' && tab !== 'ot' && (
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          {tab === 'request' ? (
            <>
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">ฟอร์มยื่นลางาน</CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2 sm:col-span-2">
                      <Label>ประเภทการลา</Label>
                      <Select value={type} onValueChange={(v) => setType(v as LeaveType)}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {LEAVE_TYPES.map((t) => (
                            <SelectItem key={t.value} value={t.value}>
                              {t.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    {type === 'unpaid' && (
                      <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 sm:col-span-2">
                        ลาไม่ได้รับค่าจ้าง: ไม่ตัดโควตาวันลา แต่ฝ่ายบุคคลจะหักค่าจ้างตามจำนวนวันที่ลา
                      </p>
                    )}
                    {type === 'annual' && (
                      <p
                        className={cn(
                          'rounded-lg px-3 py-2 text-sm sm:col-span-2',
                          annual.balance.status === 'ok' ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800',
                        )}
                      >
                        {annual.balance.status === 'ok'
                          ? `สะสมถึงวันนี้ ${annual.balance.totalAccrued} วัน · ใช้แล้ว ${annual.balance.usedDays} · รออนุมัติ ${annual.balance.pendingDays} · คงเหลือ ${annual.balance.availableDays} วัน → ขอได้อีก ${annual.balance.requestableDays} วัน`
                          : annual.balance.message}
                      </p>
                    )}
                    <div className="space-y-2">
                      <Label htmlFor="start">ตั้งแต่วันที่</Label>
                      <Input id="start" type="date" value={start} onChange={(e) => { setStart(e.target.value); if (e.target.value !== end) setDayPart('full') }} required />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="end">ถึงวันที่</Label>
                      <Input id="end" type="date" value={end} min={start} onChange={(e) => { setEnd(e.target.value); if (e.target.value !== start) setDayPart('full') }} required />
                    </div>
                    <fieldset className="space-y-2 sm:col-span-2">
                      <legend className="mb-1 text-sm font-medium">ช่วงเวลา</legend>
                      <div className="grid gap-2 sm:grid-cols-3">
                        {(['full', 'am', 'pm'] as DayPart[]).map((k) => (
                          <label
                            key={k}
                            className={cn(
                              'flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm',
                              dayPart === k ? 'border-primary bg-primary/5' : 'bg-card',
                              k !== 'full' && start !== end && 'cursor-not-allowed opacity-50',
                            )}
                          >
                            <input
                              type="radio"
                              name="day_part"
                              className="accent-[#253668]"
                              checked={dayPart === k}
                              disabled={k !== 'full' && start !== end}
                              onChange={() => setDayPart(k)}
                            />
                            {DAY_PART_LABEL[k]}
                          </label>
                        ))}
                      </div>
                      <p className="text-xs text-muted-foreground">ครึ่งวันเลือกได้เมื่อลาวันเดียว (วันที่เริ่มและสิ้นสุดตรงกัน)</p>
                    </fieldset>
                    {type === 'sick' && (
                      <div className={cn('space-y-2 rounded-lg border p-3 sm:col-span-2', needCert ? 'border-amber-300 bg-amber-50' : 'bg-muted/40')}>
                        <Label htmlFor="cert" className="flex items-center gap-1.5">
                          <Paperclip className="size-3.5" /> ใบรับรองแพทย์ {needCert ? '(จำเป็น)' : '(ไม่บังคับ)'}
                        </Label>
                        <Input
                          id="cert"
                          type="file"
                          accept="image/*,application/pdf"
                          onChange={(e) => setCertFile(e.target.files?.[0] ?? null)}
                        />
                        <p className={cn('text-xs', needCert ? 'font-medium text-amber-800' : 'text-muted-foreground')}>
                          {needCert
                            ? `ลาป่วยติดต่อกัน ${sickChain} วัน (เกิน ${SICK_CERT_AFTER_DAYS} วัน) ต้องแนบใบรับรองแพทย์ รับไฟล์รูปภาพหรือ PDF ไม่เกิน 10 MB`
                            : `ลาป่วยติดต่อกันเกิน ${SICK_CERT_AFTER_DAYS} วันต้องแนบใบรับรองแพทย์ (ลาตอนนี้ ${sickChain || days} วัน) แนบเพิ่มได้ถ้ามี`}
                        </p>
                      </div>
                    )}
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="reason">เหตุผล</Label>
                      <Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="ระบุเหตุผลการลา" />
                    </div>
                    <div className="flex items-center justify-between gap-3 sm:col-span-2">
                      <p className={cn('text-sm', overQuota ? 'font-medium text-destructive' : 'text-muted-foreground')}>
                        รวม {days} วัน{overQuota && annual.balance.status === 'ok' && ` — ขอได้ไม่เกิน ${annual.balance.requestableDays} วัน (คงเหลือ ${annual.balance.availableDays} หักรออนุมัติ ${annual.balance.pendingDays})`}
                      </p>
                      <Button type="submit" variant="accent" disabled={saving || overQuota}>
                        <Send /> {saving ? 'กำลังส่ง...' : 'ยื่นใบลา'}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="text-base">ประวัติการลาของฉัน</CardTitle>
                </CardHeader>
                <CardContent>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>ประเภท</TableHead>
                        <TableHead>วันที่</TableHead>
                        <TableHead>วัน</TableHead>
                        <TableHead>สถานะ</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {mine.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell>
                            {leaveLabel(r.leave_type)}
                            {certs[r.id] && (
                              <button type="button" className="ml-2 inline-flex items-center gap-1 text-xs text-primary underline-offset-2 hover:underline" onClick={() => openCertificate(certs[r.id])}>
                                <FileText className="size-3.5" /> ใบรับรองแพทย์
                              </button>
                            )}
                          </TableCell>
                          <TableCell>
                            {fmtDate(r.start_date)} - {fmtDate(r.end_date)}
                          </TableCell>
                          <TableCell>{r.days}</TableCell>
                          <TableCell>
                            <Badge variant={STATUS_BADGE[r.status].variant}>{STATUS_BADGE[r.status].label}</Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                      {mine.length === 0 && (
                        <TableRow>
                          <TableCell colSpan={4} className="py-8 text-center text-muted-foreground">
                            ยังไม่มีประวัติการลา
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">ใบลารออนุมัติ</CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>พนักงาน</TableHead>
                      <TableHead>ประเภท</TableHead>
                      <TableHead>วันที่</TableHead>
                      <TableHead>เหตุผล</TableHead>
                      <TableHead className="text-right">ดำเนินการ</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {queue.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell>
                          <p className="font-medium">{r.employee?.full_name}</p>
                          <p className="text-xs text-muted-foreground">{r.employee?.department}</p>
                        </TableCell>
                        <TableCell>
                          {leaveLabel(r.leave_type)}
                          {certs[r.id] ? (
                            <button type="button" className="mt-1 flex items-center gap-1 text-xs text-primary underline-offset-2 hover:underline" onClick={() => openCertificate(certs[r.id])}>
                              <FileText className="size-3.5" /> ดูใบรับรองแพทย์
                            </button>
                          ) : (
                            r.leave_type === 'sick' &&
                            r.days > SICK_CERT_AFTER_DAYS && <p className="mt-1 text-xs font-medium text-destructive">ยังไม่แนบใบรับรองแพทย์</p>
                          )}
                        </TableCell>
                        <TableCell>
                          {fmtDate(r.start_date)} - {fmtDate(r.end_date)} ({r.days} วัน)
                        </TableCell>
                        <TableCell className="max-w-48 truncate">{r.reason ?? '-'}</TableCell>
                        <TableCell className="space-x-2 text-right">
                          <Button size="sm" variant="outline" onClick={() => decide(r, 'rejected')}>
                            <X /> ไม่อนุมัติ
                          </Button>
                          <Button
                            size="sm"
                            disabled={r.leave_type === 'sick' && r.days > SICK_CERT_AFTER_DAYS && !certs[r.id]}
                            onClick={() => decide(r, 'approved')}
                          >
                            <Check /> อนุมัติ
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                    {queue.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                          ไม่มีใบลารออนุมัติ
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}
          {tab === 'approve' && <ScheduleApprovals />}
        </div>

        <div className="lg:col-span-2">
          {preview ? (
            <LineFlexPreview data={preview} onClose={() => setPreview(null)} />
          ) : (
            <div className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
              เมื่อยื่นหรืออนุมัติใบลา ระบบจะแสดงตัวอย่างข้อความแจ้งเตือนผ่าน LINE ที่นี่ (จำลอง ยังไม่ส่งจริง)
            </div>
          )}
        </div>
      </div>
      )}
    </div>
  )
}
