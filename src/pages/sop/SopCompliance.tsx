import { useMemo, useState } from 'react'
import { FileSpreadsheet, Printer } from 'lucide-react'
import { toast } from 'sonner'

import Avatar from '@/components/Avatar'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import { appliesTo, canCheckIn, deptLabel, onboardingDue, reportScope, statusFor } from '@/data/sop'
import type { SopCourse, SopSignoff } from '@/data/sop'
import { fmtDMY, isoDate } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import SopComplianceReport from './SopComplianceReport'
import { exportComplianceXlsx } from './sopExport'
import type { DeptSummary, MatrixCell, MatrixRow } from './sopExport'

export interface Employee {
  id: string
  full_name: string
  department: string
  position: string | null
  start_date: string | null
}

const CELL_CLS = { ok: 'bg-emerald-100 text-emerald-800', redo: 'bg-amber-100 text-amber-800', none: 'bg-muted text-muted-foreground', na: 'text-muted-foreground' }

export default function SopCompliance({
  courses,
  employees,
  signoffs,
  onChanged,
}: {
  courses: SopCourse[]
  employees: Employee[]
  signoffs: SopSignoff[]
  onChanged: () => void
}) {
  const { user } = useAuth()
  const [dept, setDept] = useState('')
  const [showPdf, setShowPdf] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)

  const scope = user ? reportScope(user) : null
  const mandatory = useMemo(() => courses.filter((c) => c.mandatory), [courses])
  const today = isoDate()

  const people = useMemo(() => employees.filter((e) => (!scope || scope.includes(e.department)) && (!dept || e.department === dept)), [employees, scope, dept])
  const depts = useMemo(() => [...new Set(employees.filter((e) => !scope || scope.includes(e.department)).map((e) => e.department))].sort(), [employees, scope])

  const data = useMemo(() => {
    const byEmp = new Map<string, SopSignoff[]>()
    for (const s of signoffs) byEmp.set(s.employee_id, [...(byEmp.get(s.employee_id) ?? []), s])
    const rows = people.map((e) => {
      const mine = byEmp.get(e.id) ?? []
      let passed = 0
      let total = 0
      const cells: MatrixCell[] = mandatory.map((c) => {
        if (!appliesTo(c, e.department)) return { text: '—', kind: 'na' }
        total++
        const { status, last } = statusFor(c, mine)
        if (status === 'ok') {
          passed++
          return { text: `✓ ${fmtDMY(last!.signed_at)}${last!.method === 'manual' ? ' (หัวหน้า)' : ''}`, kind: 'ok' }
        }
        if (status === 'redo') return { text: `↻ ค้าง ${last!.sop_version}`, kind: 'redo' }
        return { text: '⏳ ยังไม่เรียน', kind: 'none' }
      })
      const due = onboardingDue(e.start_date)
      const complete = total > 0 && passed === total
      const row: MatrixRow = {
        name: e.full_name,
        position: e.position ?? '',
        department: deptLabel(e.department),
        start: e.start_date ? fmtDMY(e.start_date) : '-',
        due: due ? fmtDMY(due) : '-',
        overdue: !!due && due < today && !complete && e.start_date !== null && e.start_date >= '2000-01-01' && daysSince(e.start_date, today) <= 365,
        cells,
        passed,
        total,
      }
      return { e, row, complete: total === 0 || complete }
    })
    const summary: DeptSummary[] = []
    const groups = new Map<string, typeof rows>()
    for (const r of rows) groups.set(r.e.department, [...(groups.get(r.e.department) ?? []), r])
    const all = rows.length
    const allOk = rows.filter((r) => r.complete).length
    summary.push({ dept: 'ภาพรวม', pct: all ? Math.round((allOk / all) * 100) : 0, passedPeople: allOk, people: all })
    for (const [d, rs] of [...groups].sort()) {
      const ok = rs.filter((r) => r.complete).length
      summary.push({ dept: deptLabel(d), pct: Math.round((ok / rs.length) * 100), passedPeople: ok, people: rs.length })
    }
    return { rows, summary }
  }, [people, mandatory, signoffs, today])

  const scopeLabel = dept ? deptLabel(dept) : scope ? scope.map(deptLabel).join(', ') : 'ทุกแผนก'
  const courseHeads = mandatory.map((c) => `${c.code} ${c.rev}`)

  async function checkIn(e: Employee) {
    if (!user) return
    const todo = mandatory.filter((c) => appliesTo(c, e.department) && statusFor(c, signoffs.filter((s) => s.employee_id === e.id)).status !== 'ok')
    if (todo.length === 0) return void toast.info('พนักงานผ่านครบแล้ว')
    setBusy(e.id)
    const { error } = await supabase.from('sop_signoffs').insert(
      todo.map((c) => ({ course_id: c.id, employee_id: e.id, sop_code: c.code, sop_version: c.rev, method: 'manual', signed_by: user.id })),
    )
    setBusy(null)
    if (error) return void toast.error('บันทึกไม่สำเร็จ', { description: error.message })
    toast.success(`ติ๊กผ่านให้ ${e.full_name} (${todo.length} SOP)`)
    onChanged()
  }

  async function xlsx() {
    try {
      await exportComplianceXlsx({ courses: courseHeads, rows: data.rows.map((r) => r.row), summary: data.summary, scopeLabel })
    } catch (err) {
      toast.error('Export ไม่สำเร็จ', { description: String(err) })
    }
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-muted-foreground">
          {scope ? 'แสดงเฉพาะแผนกของคุณ' : 'ทุกแผนก'} · ผ่านครบ = ผ่าน SOP บังคับทุกเรื่องที่เกี่ยวข้องในเวอร์ชันล่าสุด
        </p>
        <select aria-label="แผนก" className="h-11 rounded-md border bg-card px-3 text-sm" value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">แผนก: ทั้งหมด</option>
          {depts.map((d) => (
            <option key={d} value={d}>
              {deptLabel(d)}
            </option>
          ))}
        </select>
        <Button variant="outline" className="h-11" onClick={xlsx}>
          <FileSpreadsheet className="size-4" />
          Export Excel
        </Button>
        <Button variant="outline" className="h-11" onClick={() => setShowPdf(true)}>
          <Printer className="size-4" />
          Export PDF
        </Button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {data.summary.slice(0, 8).map((s, i) => (
          <div key={s.dept} className={cn('rounded-xl border border-t-4 bg-card p-4', i === 0 ? 'border-t-accent' : 'border-t-softblue')}>
            <div className="text-xs text-muted-foreground">{s.dept}</div>
            <div className="font-heading text-3xl font-semibold text-primary">{s.pct}%</div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full bg-primary" style={{ width: `${s.pct}%` }} />
            </div>
            <div className="mt-1.5 text-xs text-muted-foreground">
              ผ่านครบ {s.passedPeople} จาก {s.people} คน
            </div>
          </div>
        ))}
      </div>

      <section className="mt-5 overflow-hidden rounded-xl border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
          <h2 className="text-base">SOP Compliance Matrix · {scopeLabel}</h2>
          <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
            <span><b className="text-emerald-700">✓</b> ผ่านเวอร์ชันล่าสุด</span>
            <span><b className="text-amber-700">↻</b> ค้างเวอร์ชันเก่า</span>
            <span><b>⏳</b> ยังไม่เรียน</span>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-sm">
            <thead>
              <tr className="bg-muted/50 text-left text-xs text-muted-foreground">
                <th className="px-4 py-2.5 font-semibold">พนักงาน</th>
                <th className="px-3 py-2.5 font-semibold">Onboarding ครบกำหนด</th>
                {mandatory.map((c) => (
                  <th key={c.id} className="px-3 py-2.5 font-semibold">
                    {c.code}
                    <br />
                    <span className="font-normal">{c.rev}</span>
                  </th>
                ))}
                <th className="px-3 py-2.5 font-semibold">ผ่านรวม</th>
                <th className="px-4 py-2.5 text-right font-semibold">Manual Check-in</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map(({ e, row, complete }) => (
                <tr key={e.id} className="border-t">
                  <td className="px-4 py-2">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={e.full_name} className="size-8" />
                      <div className="min-w-0">
                        <div className="truncate font-medium">{e.full_name}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {e.position ?? '-'} · {deptLabel(e.department)}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className={cn('px-3 py-2 text-xs', row.overdue && 'font-semibold text-red-600')}>
                    {row.due}
                    {row.overdue && <div>เกินกำหนด</div>}
                  </td>
                  {row.cells.map((c, i) => (
                    <td key={i} className="px-3 py-2">
                      <span className={cn('inline-block whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-semibold', CELL_CLS[c.kind])}>{c.text}</span>
                    </td>
                  ))}
                  <td className="px-3 py-2 font-heading font-medium">
                    {row.passed} / {row.total}
                  </td>
                  <td className="px-4 py-2 text-right">
                    {user && canCheckIn(user, e.department) && (
                      <Button variant="outline" size="sm" className="min-h-11" disabled={complete || busy === e.id} onClick={() => checkIn(e)}>
                        ติ๊กผ่านให้
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
              {data.rows.length === 0 && (
                <tr>
                  <td colSpan={mandatory.length + 4} className="py-8 text-center text-sm text-muted-foreground">
                    ไม่มีพนักงานในขอบเขตนี้
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="border-t px-4 py-3 text-xs text-muted-foreground">
          Manual Check-in บันทึกชื่อผู้ติ๊ก วันเวลา และระบุว่าเป็น "ติ๊กโดยหัวหน้างาน" (ใช้กรณีเปิดวิดีโออบรมร่วมกันในห้องประชุมหรือหน้างาน)
        </p>
      </section>

      {showPdf && <SopComplianceReport courses={courseHeads} rows={data.rows.map((r) => r.row)} summary={data.summary} scopeLabel={scopeLabel} onClose={() => setShowPdf(false)} />}
    </div>
  )
}

function daysSince(a: string, b: string) {
  return Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86_400_000)
}
