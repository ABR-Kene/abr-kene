import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { AlertTriangle, CalendarCheck, ChevronLeft, ChevronRight, Download, Eraser, FileUp, Save, Wand2 } from 'lucide-react'

import PageHeader from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useAuth } from '@/context/AuthContext'
import { isoDate } from '@/lib/format'
import {
  WEEKDAYS_TH,
  daysUntil,
  defaultCodeFor,
  fmtShort,
  fmtShortYear,
  nextPeriod,
  offDayWarnings,
  parseISO,
  periodFor,
  prevPeriod,
  weekdayOf,
} from '@/lib/shifts'
import { buildTemplate, parseTemplate } from '@/lib/shiftTemplate'
import { supabase } from '@/lib/supabase'
import { useShiftTypes } from '@/lib/useShiftTypes'
import { cn } from '@/lib/utils'
import { DEPARTMENTS } from '@/types'
import type { ShiftAssignment } from '@/types/db'

import ShiftChip from './ShiftChip'

interface Emp {
  id: string
  code: string
  name: string
}
type Grid = Record<string, Record<string, string>>

const SHORT: Record<string, string> = { OFFICE: 'ออฟ', OFF: 'หยุด' }
const cloneGrid = (g: Grid): Grid => Object.fromEntries(Object.entries(g).map(([k, v]) => [k, { ...v }]))

export default function ShiftPlanner() {
  const { user } = useAuth()
  const today = isoDate()
  const isTop = !!user && user.role <= 2
  const [dept, setDept] = useState<string>(user?.department ?? 'Front Office')
  // Planning normally targets the next period.
  const [period, setPeriod] = useState(() => nextPeriod(periodFor(today)))
  const [emps, setEmps] = useState<Emp[]>([])
  const [grid, setGrid] = useState<Grid>({})
  const [orig, setOrig] = useState<Grid>({})
  const [brush, setBrush] = useState('OFFICE')
  const [saving, setSaving] = useState(false)
  const [loading, setLoading] = useState(true)
  const [importErrors, setImportErrors] = useState<string[]>([])
  const { types, byCode } = useShiftTypes()
  const painting = useRef(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const canEdit = !!user && user.role <= 3 && (isTop || dept === user.department) && period.end >= today
  const isOff = useCallback((c: string) => byCode[c]?.is_off ?? false, [byCode])

  useEffect(() => {
    const up = () => (painting.current = false)
    window.addEventListener('pointerup', up)
    return () => window.removeEventListener('pointerup', up)
  }, [])

  useEffect(() => {
    let cancelled = false
    async function load() {
      setLoading(true)
      setImportErrors([])
      const { data: people } = await supabase
        .from('profiles')
        .select('id, employee_code, full_name')
        .eq('department', dept)
        .order('full_name')
      const list: Emp[] = ((people as { id: string; employee_code: string | null; full_name: string }[]) ?? []).map((p) => ({
        id: p.id,
        code: p.employee_code ?? p.id,
        name: p.full_name,
      }))
      const g: Grid = Object.fromEntries(list.map((e) => [e.id, {}]))
      if (list.length) {
        const { data } = await supabase
          .from('shift_assignments')
          .select('*')
          .in('employee_id', list.map((e) => e.id))
          .gte('work_date', period.start)
          .lte('work_date', period.end)
        for (const a of (data as ShiftAssignment[]) ?? []) if (g[a.employee_id]) g[a.employee_id][a.work_date] = a.shift_code
      }
      if (cancelled) return
      setEmps(list)
      setGrid(g)
      setOrig(cloneGrid(g))
      setLoading(false)
    }
    load()
    return () => {
      cancelled = true
    }
  }, [dept, period])

  const changes = useMemo(() => {
    const upserts: { employee_id: string; work_date: string; shift_code: string }[] = []
    const removals: Record<string, string[]> = {}
    for (const e of emps) {
      for (const d of period.days) {
        const now = grid[e.id]?.[d]
        const was = orig[e.id]?.[d]
        if (now && now !== was) upserts.push({ employee_id: e.id, work_date: d, shift_code: now })
        if (!now && was) (removals[e.id] ??= []).push(d)
      }
    }
    return { upserts, removals, count: upserts.length + Object.values(removals).reduce((s, a) => s + a.length, 0) }
  }, [emps, grid, orig, period])

  const stats = useMemo(() => {
    const completeEmps = emps.filter((e) => period.days.every((d) => grid[e.id]?.[d])).length
    return { completeEmps, total: emps.length }
  }, [emps, grid, period])

  function paint(empId: string, day: string) {
    if (!canEdit) return
    setGrid((g) => {
      const row = { ...(g[empId] ?? {}) }
      if (brush) row[day] = brush
      else delete row[day]
      return { ...g, [empId]: row }
    })
  }

  function fillDefaults(onlyEmp?: string) {
    setGrid((g) => {
      const next = cloneGrid(g)
      for (const e of emps) {
        if (onlyEmp && e.id !== onlyEmp) continue
        for (const d of period.days) if (!next[e.id][d]) next[e.id][d] = defaultCodeFor(d)
      }
      return next
    })
  }

  async function save() {
    setSaving(true)
    try {
      const rows = changes.upserts.map((r) => ({ ...r, created_by: user?.id }))
      for (let i = 0; i < rows.length; i += 500) {
        const { error } = await supabase.from('shift_assignments').upsert(rows.slice(i, i + 500), { onConflict: 'employee_id,work_date' })
        if (error) throw error
      }
      for (const [empId, dates] of Object.entries(changes.removals)) {
        const { error } = await supabase.from('shift_assignments').delete().eq('employee_id', empId).in('work_date', dates)
        if (error) throw error
      }
      setOrig(cloneGrid(grid))
      toast.success('บันทึกตารางกะแล้ว', { description: `${changes.count} ช่อง · รอบ ${period.label}` })
    } catch (err) {
      toast.error('บันทึกไม่สำเร็จ', { description: err instanceof Error ? err.message : String(err) })
    } finally {
      setSaving(false)
    }
  }

  async function downloadTemplate() {
    const existing: Record<string, Record<string, string>> = {}
    for (const e of emps) existing[e.code] = grid[e.id] ?? {}
    const buf = await buildTemplate({
      period,
      department: dept,
      employees: emps.map((e) => ({ employee_code: e.code, full_name: e.name })),
      shiftTypes: types,
      existing,
    })
    const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `shift-template_${dept.replace(/\s+/g, '-')}_${period.start}_${period.end}.xlsx`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function importFile(file: File | undefined) {
    if (!file) return
    try {
      const { assignments, errors } = await parseTemplate(await file.arrayBuffer(), new Set(types.map((t) => t.code)))
      const byCodeEmp = new Map(emps.map((e) => [e.code, e]))
      const unknown = new Set<string>()
      let outside = 0
      let applied = 0
      const next = cloneGrid(grid)
      for (const a of assignments) {
        const emp = byCodeEmp.get(a.employee_code)
        if (!emp) {
          unknown.add(a.employee_code)
          continue
        }
        if (a.work_date < period.start || a.work_date > period.end) {
          outside++
          continue
        }
        next[emp.id][a.work_date] = a.shift_code
        applied++
      }
      const msgs = [...errors]
      if (unknown.size) msgs.push(`ไม่พบรหัสพนักงานในแผนก ${dept}: ${[...unknown].join(', ')}`)
      if (outside) msgs.push(`ข้ามข้อมูล ${outside} ช่อง เพราะวันที่อยู่นอกรอบ ${period.label}`)
      setImportErrors(msgs)
      if (applied > 0) {
        setGrid(next)
        toast.success(`นำเข้า ${applied} ช่อง`, { description: 'ตรวจสอบตารางแล้วกด "บันทึก" เพื่อยืนยัน' })
      } else {
        toast.error('ไม่มีข้อมูลที่นำเข้าได้')
      }
    } catch {
      toast.error('อ่านไฟล์ไม่สำเร็จ', { description: 'กรุณาใช้ไฟล์ .xlsx จาก Template ของระบบ' })
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  if (!user) return null
  if (user.role > 3) {
    return (
      <div>
        <PageHeader title="จัดตารางกะ" />
        <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">หัวหน้าแผนกเป็นผู้จัดตารางกะ</p>
      </div>
    )
  }

  const isFuture = period.start > today
  const daysLeft = daysUntil(period.deadline, today)
  const allDone = stats.total > 0 && stats.completeEmps === stats.total
  let banner: { tone: 'ok' | 'warn' | 'late' | 'info'; text: string }
  if (!isFuture) {
    banner = {
      tone: 'info',
      text: period.end < today ? 'รอบนี้สิ้นสุดแล้ว ดูได้อย่างเดียว' : 'รอบปัจจุบัน แก้ไขได้ แต่ควรกำหนดตารางล่วงหน้าก่อนเริ่มรอบ',
    }
  } else if (allDone) {
    banner = { tone: 'ok', text: `กรอกตารางกะครบทุกคนแล้ว (กำหนดส่ง ${fmtShortYear(period.deadline)})` }
  } else if (daysLeft < 0) {
    banner = { tone: 'late', text: `เลยกำหนดส่งตารางกะแล้ว ${-daysLeft} วัน (กำหนด ${fmtShortYear(period.deadline)})` }
  } else {
    banner = {
      tone: 'warn',
      text: `ต้องส่งตารางกะภายใน ${fmtShortYear(period.deadline)} (อีก ${daysLeft} วัน) ล่วงหน้า 7 วันก่อนเริ่มรอบ`,
    }
  }
  const toneClass = {
    ok: 'border-emerald-300 bg-emerald-50 text-emerald-900',
    warn: 'border-amber-300 bg-amber-50 text-amber-900',
    late: 'border-red-300 bg-red-50 text-red-900',
    info: 'border-border bg-muted/50 text-muted-foreground',
  }[banner.tone]

  return (
    <div>
      <PageHeader
        title="จัดตารางกะแผนก"
        description="หัวหน้าแผนกกำหนดกะรายวันของพนักงาน รอบ 21 ถึง 20 ของเดือนถัดไป"
        actions={
          <Button variant="accent" onClick={save} disabled={!canEdit || saving || changes.count === 0}>
            <Save /> {saving ? 'กำลังบันทึก...' : changes.count ? `บันทึก (${changes.count})` : 'บันทึก'}
          </Button>
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" onClick={() => setPeriod(prevPeriod(period))} aria-label="รอบก่อนหน้า">
            <ChevronLeft />
          </Button>
          <div className="min-w-48 text-center">
            <p className="font-heading font-semibold text-primary">{period.label}</p>
            <p className="text-xs text-muted-foreground">จ่ายเงินเดือน {fmtShortYear(period.payDate)}</p>
          </div>
          <Button variant="outline" size="icon" onClick={() => setPeriod(nextPeriod(period))} aria-label="รอบถัดไป">
            <ChevronRight />
          </Button>
        </div>
        {isTop && (
          <div className="w-52">
            <Select value={dept} onValueChange={setDept}>
              <SelectTrigger aria-label="แผนก">
                <SelectValue />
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
        )}
        {!isTop && <span className="rounded-md bg-secondary/40 px-3 py-1.5 text-sm font-medium text-primary">{dept}</span>}
      </div>

      <div className={cn('mb-4 flex items-start gap-2 rounded-lg border px-4 py-3 text-sm', toneClass)} role="status">
        <CalendarCheck className="mt-0.5 size-4 shrink-0" />
        <div>
          <p>{banner.text}</p>
          <p className="mt-0.5 text-xs opacity-80">
            กรอกครบ {stats.completeEmps} / {stats.total} คน
          </p>
        </div>
      </div>

      {canEdit && (
        <Card className="mb-4 py-3">
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">เลือกกะแล้วคลิกหรือลากที่ช่องในตาราง:</span>
              {types.map((t) => (
                <button
                  key={t.code}
                  type="button"
                  onClick={() => setBrush(t.code)}
                  className={cn('rounded-lg border-2 p-0.5 transition', brush === t.code ? 'border-accent' : 'border-transparent')}
                  aria-pressed={brush === t.code}
                  title={t.name}
                >
                  <ShiftChip type={t} code={SHORT[t.code] ?? t.code} className="px-2.5 py-1" />
                </button>
              ))}
              <button
                type="button"
                onClick={() => setBrush('')}
                className={cn('flex items-center gap-1 rounded-lg border-2 px-2 py-1 text-xs', brush === '' ? 'border-accent' : 'border-transparent bg-muted')}
                aria-pressed={brush === ''}
              >
                <Eraser className="size-3.5" /> ลบ
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => fillDefaults()}>
                <Wand2 /> เติมค่าเริ่มต้นช่องว่าง (ออฟฟิศ จ-ศ / หยุด ส-อา)
              </Button>
              <Button size="sm" variant="outline" onClick={downloadTemplate} disabled={emps.length === 0}>
                <Download /> ดาวน์โหลด Template (.xlsx)
              </Button>
              <Button size="sm" variant="outline" onClick={() => fileRef.current?.click()} disabled={emps.length === 0}>
                <FileUp /> นำเข้าไฟล์ Template
              </Button>
              <input ref={fileRef} type="file" accept=".xlsx" className="hidden" onChange={(e) => importFile(e.target.files?.[0])} />
            </div>
          </CardContent>
        </Card>
      )}

      {importErrors.length > 0 && (
        <div className="mb-4 rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900" role="alert">
          <p className="font-medium">พบปัญหาตอนนำเข้า ({importErrors.length})</p>
          <ul className="mt-1 list-inside list-disc space-y-0.5 text-xs">
            {importErrors.slice(0, 8).map((m, i) => (
              <li key={i}>{m}</li>
            ))}
            {importErrors.length > 8 && <li>และอีก {importErrors.length - 8} รายการ</li>}
          </ul>
        </div>
      )}

      <Card className="py-0">
        <CardContent className="px-0">
          <div className="overflow-x-auto select-none">
            <table className="border-separate border-spacing-0 text-xs">
              <thead>
                <tr>
                  <th className="sticky left-0 z-20 min-w-40 border-b bg-card px-3 py-2 text-left font-medium text-muted-foreground">พนักงาน</th>
                  {period.days.map((d) => {
                    const wd = weekdayOf(d)
                    const weekend = wd === 0 || wd === 6
                    return (
                      <th key={d} className={cn('min-w-9 border-b px-0.5 py-1 text-center font-medium', weekend ? 'bg-accent/15 text-accent-foreground' : 'text-muted-foreground')}>
                        <span className="block">{WEEKDAYS_TH[wd]}</span>
                        <span className="block text-sm text-foreground">{parseISO(d).d}</span>
                      </th>
                    )
                  })}
                </tr>
              </thead>
              <tbody>
                {emps.map((e) => {
                  const warns = offDayWarnings(period, grid[e.id] ?? {}, isOff)
                  return (
                    <tr key={e.id}>
                      <td className="sticky left-0 z-10 border-b bg-card px-3 py-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="min-w-0 truncate font-medium">{e.name}</span>
                          <span className="flex shrink-0 items-center gap-1">
                            {warns.length > 0 && (
                              <span title={warns.join('\n')} className="text-amber-600" aria-label={warns.join(', ')}>
                                <AlertTriangle className="size-4" />
                              </span>
                            )}
                            {canEdit && (
                              <button type="button" onClick={() => fillDefaults(e.id)} className="text-muted-foreground hover:text-primary" title="เติมค่าเริ่มต้นช่องว่างของคนนี้" aria-label={`เติมค่าเริ่มต้น ${e.name}`}>
                                <Wand2 className="size-3.5" />
                              </button>
                            )}
                          </span>
                        </div>
                      </td>
                      {period.days.map((d) => {
                        const code = grid[e.id]?.[d]
                        const t = code ? byCode[code] : undefined
                        return (
                          <td key={d} className="border-b p-0.5">
                            <button
                              type="button"
                              disabled={!canEdit}
                              onPointerDown={() => {
                                painting.current = true
                                paint(e.id, d)
                              }}
                              onPointerEnter={(ev) => {
                                if (painting.current && ev.buttons === 1) paint(e.id, d)
                              }}
                              title={t ? t.name : 'ยังไม่กำหนด'}
                              className={cn(
                                'flex h-8 w-9 items-center justify-center rounded text-[10px] font-semibold',
                                !code && 'border border-dashed text-muted-foreground/40',
                                canEdit && 'cursor-pointer hover:ring-2 hover:ring-accent/60',
                              )}
                              style={t ? { backgroundColor: t.color, color: t.text_color } : undefined}
                            >
                              {code ? (SHORT[code] ?? code) : '+'}
                            </button>
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {!loading && emps.length === 0 && (
            <p className="p-8 text-center text-sm text-muted-foreground">ยังไม่มีพนักงานในแผนก {dept}</p>
          )}
          {loading && <p className="p-8 text-center text-sm text-muted-foreground">กำลังโหลด...</p>}
        </CardContent>
      </Card>
      <p className="mt-3 text-xs text-muted-foreground">
        {fmtShort(period.start)} - {fmtShort(period.end)} · ไอคอนเตือนคือสัปดาห์ (จ-อา) ที่กรอกครบแล้วแต่หยุดไม่ครบ 2 วัน
      </p>
    </div>
  )
}
