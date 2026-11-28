import { useMemo, useState } from 'react'
import { CalendarClock, Plus, Search } from 'lucide-react'
import { Link } from 'react-router-dom'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/context/AuthContext'
import { SOP_DEPARTMENTS, appliesTo, canCreateSop, daysUntil, deptLabel, onboardingDue, statusFor } from '@/data/sop'
import type { SopCourse, SopSignoff, SopStatus } from '@/data/sop'
import { fmtDMY, isoDate } from '@/lib/format'
import { cn } from '@/lib/utils'
import { parseVideoUrl } from '@/utils/videoParser'

const ST: Record<SopStatus, { text: string; cls: string }> = {
  none: { text: 'ยังไม่เรียน', cls: 'bg-muted text-muted-foreground' },
  ok: { text: 'ผ่านแล้ว ✓', cls: 'bg-emerald-100 text-emerald-800' },
  redo: { text: 'ต้องเรียนซ้ำ · มีอัปเดต SOP ใหม่', cls: 'bg-amber-100 text-amber-800' },
}

export default function SopLibrary({
  courses,
  signoffs,
  startDate,
  onAdd,
}: {
  courses: SopCourse[]
  signoffs: SopSignoff[]
  startDate: string | null
  onAdd: () => void
}) {
  const { user } = useAuth()
  const [q, setQ] = useState('')
  const [dept, setDept] = useState('')
  const [status, setStatus] = useState('')
  if (!user) return null

  const mandatoryMine = courses.filter((c) => c.mandatory && appliesTo(c, user.department))
  const passed = mandatoryMine.filter((c) => statusFor(c, signoffs).status === 'ok').length
  const pct = mandatoryMine.length ? Math.round((passed / mandatoryMine.length) * 100) : 100
  const redo = mandatoryMine.filter((c) => statusFor(c, signoffs).status === 'redo').length

  const due = onboardingDue(startDate)
  const left = due ? daysUntil(due, isoDate()) : null
  const showOnboarding = due !== null && left !== null && left > -365 && (passed < mandatoryMine.length || left >= 0)

  const list = useMemo(() => {
    const t = q.trim().toLowerCase()
    return courses.filter((c) => {
      if (t && !c.code.toLowerCase().includes(t) && !c.title.toLowerCase().includes(t)) return false
      if (dept && !c.departments.includes(dept)) return false
      if (status && statusFor(c, signoffs).status !== status) return false
      return true
    })
  }, [courses, signoffs, q, dept, status])

  return (
    <div>
      <div className="rounded-xl border border-t-4 border-t-accent bg-card p-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-sm">SOP บังคับของคุณ</h2>
          <span className="font-heading text-2xl font-semibold text-primary">{pct}%</span>
        </div>
        <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">
          ผ่านแล้ว {passed} จาก {mandatoryMine.length}
          {mandatoryMine.length - passed > 0 && ` · เหลือ ${mandatoryMine.length - passed}`}
          {redo > 0 && ` (มีอัปเดตใหม่ ${redo})`}
        </p>
        {showOnboarding && due && left !== null && passed < mandatoryMine.length && (
          <div
            className={cn(
              'mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-sm',
              left < 0 ? 'border-red-300 bg-red-50 text-red-800' : left <= 14 ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-border bg-muted/50',
            )}
          >
            <CalendarClock className="mt-0.5 size-4 shrink-0" />
            <span>
              Onboarding: ต้องผ่าน SOP บังคับครบภายใน <b>{fmtDMY(due)}</b> (90 วันหลังเริ่มงาน) —{' '}
              {left < 0 ? `เกินกำหนดแล้ว ${-left} วัน` : left === 0 ? 'ครบกำหนดวันนี้' : `เหลืออีก ${left} วัน`}
            </span>
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="h-11 pl-9" placeholder="ค้นหารหัส SOP หรือชื่อเรื่อง" aria-label="ค้นหา" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select aria-label="แผนก" className="h-11 rounded-md border bg-card px-3 text-sm" value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">แผนก: ทั้งหมด</option>
          {SOP_DEPARTMENTS.map((d) => (
            <option key={d} value={d}>
              {deptLabel(d)}
            </option>
          ))}
        </select>
        <select aria-label="สถานะ" className="h-11 rounded-md border bg-card px-3 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">สถานะ: ทั้งหมด</option>
          <option value="none">ยังไม่เรียน</option>
          <option value="ok">ผ่านแล้ว</option>
          <option value="redo">ต้องเรียนซ้ำ</option>
        </select>
        {canCreateSop(user) && (
          <Button className="h-11" onClick={onAdd}>
            <Plus className="size-4" />
            เพิ่ม SOP
          </Button>
        )}
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((c) => {
          const v = parseVideoUrl(c.video_url)
          const st = ST[statusFor(c, signoffs).status]
          return (
            <Link key={c.id} to={`/sop/${c.id}`} className="group overflow-hidden rounded-xl border bg-card transition hover:shadow-md">
              <div className="relative flex aspect-video items-center justify-center bg-softblue/60">
                {v?.thumbnail ? (
                  <img src={v.thumbnail} alt="" loading="lazy" className="size-full object-cover" />
                ) : (
                  v?.ratio === '9:16' && <div className="h-[84%] aspect-[9/16] rounded bg-[#1b2a52]" />
                )}
                <span className="absolute grid size-11 place-items-center rounded-full bg-white/90 text-primary shadow">▶</span>
                <span className="absolute left-2.5 top-2.5 rounded-md bg-[#1f2a44] px-2 py-0.5 text-[11px] font-semibold text-white">{v?.label ?? 'Video'}</span>
              </div>
              <div className="flex flex-col gap-1.5 p-3.5">
                <span className="text-xs font-semibold text-muted-foreground">
                  {c.code} | {c.rev}
                </span>
                <h3 className="font-heading text-[15px] font-medium leading-snug">{c.title}</h3>
                <div className="flex flex-wrap gap-1.5">
                  {c.departments.map((d) => (
                    <Badge key={d} variant="secondary">
                      {deptLabel(d)}
                    </Badge>
                  ))}
                  {c.mandatory && <Badge className="border-transparent bg-accent/30 text-amber-900">บังคับ (Mandatory)</Badge>}
                </div>
                <span className={cn('mt-0.5 w-fit rounded-md px-2.5 py-1 text-xs font-semibold', st.cls)}>{st.text}</span>
              </div>
            </Link>
          )
        })}
      </div>
      {list.length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">ไม่พบ SOP ตามเงื่อนไขที่เลือก</p>}
    </div>
  )
}
