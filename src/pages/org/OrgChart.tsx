import { useEffect, useMemo, useState } from 'react'
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Mail,
  Phone,
  Search,
  UserRound,
  Users,
  X,
} from 'lucide-react'

import PageHeader from '@/components/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/context/AuthContext'
import {
  DEPT_TH,
  LEVEL_FILTERS,
  MOCK_PEOPLE,
  ORG_DEPARTMENTS,
  ROLE_LABEL,
  buildOrg,
  levelOf,
  orgDept,
  personMatches,
  reportsTo,
  type DeptNode,
  type LevelFilter,
  type OrgPerson,
  type OrgTree,
} from '@/data/orgchart'
import { canManageProfiles } from '@/lib/access'
import { fmtDMY } from '@/lib/format'
import { signedUrls } from '@/lib/images'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import type { RoleLevel } from '@/types'

// ------------------------------------------------------------------ photos
const urlCache = new Map<string, string>()

function useSigned(path: string | null | undefined) {
  const [url, setUrl] = useState<string | null>(path ? (urlCache.get(path) ?? null) : null)
  useEffect(() => {
    if (!path) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setUrl(null)
      return
    }
    if (urlCache.has(path)) {
      setUrl(urlCache.get(path)!)
      return
    }
    let off = false
    signedUrls([path], 3000).then((m) => {
      if (m[path]) urlCache.set(path, m[path])
      if (!off) setUrl(m[path] ?? null)
    })
    return () => {
      off = true
    }
  }, [path])
  return url
}

const initials = (name: string) => name.trim().slice(0, 1).toUpperCase()

function Photo({ p, className, big }: { p: OrgPerson; className?: string; big?: boolean }) {
  const url = useSigned(big ? (p.avatar_path ?? p.avatar_thumb_path) : p.avatar_thumb_path)
  return url ? (
    <img src={url} alt={p.full_name} className={cn('rounded-full object-cover', className)} />
  ) : (
    <span
      className={cn('flex items-center justify-center rounded-full bg-secondary font-heading font-semibold text-secondary-foreground', className)}
    >
      {initials(p.full_name)}
    </span>
  )
}

/** Round avatar: hover shows a large preview card, click opens the photo full screen. */
function PersonAvatar({ p, size = 'size-8', onZoom }: { p: OrgPerson; size?: string; onZoom: (p: OrgPerson) => void }) {
  const big = useSigned(p.avatar_path ?? p.avatar_thumb_path)
  return (
    <span className="group/av relative inline-flex shrink-0">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation()
          onZoom(p)
        }}
        aria-label={`ดูรูป ${p.full_name}`}
        className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
      >
        <Photo p={p} className={cn(size, size === 'size-24' ? 'text-3xl' : size === 'size-12' ? 'text-base' : 'text-xs')} />
      </button>
      <span className="pointer-events-none absolute top-full left-0 z-40 mt-2 hidden w-52 rounded-xl border bg-card p-2 text-center shadow-xl group-hover/av:block">
        {big ? (
          <img src={big} alt="" className="h-44 w-full rounded-lg object-cover" />
        ) : (
          <span className="flex h-44 w-full items-center justify-center rounded-lg bg-secondary/60 font-heading text-5xl font-semibold text-primary">
            {initials(p.full_name)}
          </span>
        )}
        <span className="mt-2 block font-heading text-sm font-semibold text-foreground">{p.full_name}</span>
        <span className="block text-xs text-muted-foreground">
          {p.nickname ? `ชื่อเล่น: ${p.nickname} · ` : ''}
          {p.position}
        </span>
        <span className="mt-1 inline-block rounded-full bg-secondary/50 px-2 text-[11px] font-semibold text-primary">{orgDept(p.department)}</span>
        <span className="mt-1 block text-[11px] text-muted-foreground">แตะรูปเพื่อขยายเต็มจอ</span>
      </span>
    </span>
  )
}

function Lightbox({ p, onClose }: { p: OrgPerson; onClose: () => void }) {
  const url = useSigned(p.avatar_path ?? p.avatar_thumb_path)
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-4 bg-black/85 p-4" onClick={onClose} role="dialog" aria-label={p.full_name}>
      <button className="absolute top-3 right-3 flex size-11 items-center justify-center rounded-full bg-white/10 text-white" onClick={onClose} aria-label="ปิด">
        <X className="size-6" />
      </button>
      {url ? (
        <img src={url} alt={p.full_name} className="max-h-[70vh] max-w-full rounded-2xl object-contain" onClick={(e) => e.stopPropagation()} />
      ) : (
        <span className="flex size-64 items-center justify-center rounded-2xl bg-secondary font-heading text-8xl font-semibold text-primary">{initials(p.full_name)}</span>
      )}
      <div className="text-center text-white" onClick={(e) => e.stopPropagation()}>
        <div className="font-heading text-xl font-semibold">{p.full_name}</div>
        <div className="text-sm text-white/80">
          {p.nickname ? `ชื่อเล่น: ${p.nickname} · ` : ''}
          {p.position} · {orgDept(p.department)}
        </div>
      </div>
    </div>
  )
}

// ------------------------------------------------------------------ drawer
function Field({ icon: Icon, label, children }: { icon: typeof Mail; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3 border-t py-3 text-sm">
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="break-words font-medium">{children}</div>
      </div>
    </div>
  )
}

function ProfileDrawer({
  p,
  tree,
  canSeePersonal,
  onClose,
  onZoom,
  onOpen,
}: {
  p: OrgPerson
  tree: OrgTree
  canSeePersonal: boolean
  onClose: () => void
  onZoom: (p: OrgPerson) => void
  onOpen: (p: OrgPerson) => void
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  const bosses = reportsTo(p, tree)
  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <aside
        role="dialog"
        aria-label="Profile Quick-View"
        className="absolute top-0 right-0 flex h-full w-full flex-col overflow-y-auto bg-card shadow-2xl sm:w-[420px]"
      >
        <div className="flex items-center justify-between bg-primary px-5 py-3 text-primary-foreground">
          <span className="font-heading text-sm font-medium">Profile Quick-View</span>
          <button onClick={onClose} aria-label="ปิด" className="-mr-2 flex size-11 items-center justify-center">
            <X className="size-5" />
          </button>
        </div>
        <div className="flex flex-col items-center px-5 pt-6 pb-2 text-center">
          <PersonAvatar p={p} size="size-24" onZoom={onZoom} />
          <h2 className="mt-3 text-lg">{p.full_name}</h2>
          {p.nickname && <div className="text-sm text-muted-foreground">ชื่อเล่น: {p.nickname}</div>}
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <Badge variant="secondary">Role {p.role_level} · {ROLE_LABEL[p.role_level]}</Badge>
            <Badge variant="outline">{p.department === orgDept(p.department) ? p.department : `${p.department} (${orgDept(p.department)})`}</Badge>
          </div>
        </div>
        <div className="px-5 pb-8">
          <Field icon={UserRound} label="ตำแหน่ง">{p.position || '-'}</Field>
          <Field icon={Phone} label="เบอร์ภายใน (Ext.)">{p.ext ? `Ext. ${p.ext}` : '-'}</Field>
          {p.email && <Field icon={Mail} label="อีเมลบริษัท">{p.email}</Field>}
          {canSeePersonal && p.personal_email && <Field icon={Mail} label="อีเมลส่วนตัว">{p.personal_email}</Field>}
          {!p.email && !(canSeePersonal && p.personal_email) && <Field icon={Mail} label="อีเมล">ไม่มี</Field>}
          <Field icon={CalendarDays} label="วันที่เริ่มงาน">{p.start_date ? fmtDMY(p.start_date) : '-'}</Field>
          <Field icon={Users} label="หัวหน้าโดยตรง (Reports To)">
            {bosses.length ? (
              bosses.map((boss) => (
                <button key={boss.id} onClick={() => onOpen(boss)} className="block text-left text-primary underline-offset-2 hover:underline">
                  {boss.full_name} <span className="font-normal text-muted-foreground">· {boss.position}</span>
                </button>
              ))
            ) : (
              '-'
            )}
          </Field>
        </div>
      </aside>
    </div>
  )
}

// ------------------------------------------------------------------ cards
interface Ctx {
  q: string
  onOpen: (p: OrgPerson) => void
  onZoom: (p: OrgPerson) => void
}

function PersonRow({ p, ctx, tone }: { p: OrgPerson; ctx: Ctx; tone: 'manager' | 'supervisor' | 'operation' }) {
  const hit = personMatches(p, ctx.q)
  return (
    <div className={cn('flex items-center gap-2 rounded-lg', hit && 'bg-accent/30 ring-1 ring-accent', tone !== 'operation' && 'border bg-card p-2')}>
      <PersonAvatar p={p} size={tone === 'manager' ? 'size-10' : 'size-8'} onZoom={ctx.onZoom} />
      <button type="button" onClick={() => ctx.onOpen(p)} className="min-h-11 min-w-0 flex-1 text-left">
        <span className={cn('block truncate leading-tight', tone === 'manager' ? 'font-heading text-sm font-semibold' : 'text-sm', hit && 'font-semibold')}>
          {p.full_name}
          {p.nickname && <span className="font-normal text-muted-foreground"> ({p.nickname})</span>}
        </span>
        <span className="block truncate text-xs text-muted-foreground">{p.position}</span>
      </button>
      {tone === 'supervisor' && <span className="rounded-full bg-secondary/60 px-2 text-[11px] font-semibold text-primary">SUP</span>}
    </div>
  )
}

function DeptCard({
  d,
  ctx,
  level,
  open,
  onToggle,
}: {
  d: DeptNode
  ctx: Ctx
  level: LevelFilter
  open: boolean
  onToggle: () => void
}) {
  const ok = (p: OrgPerson) => level === 'all' || levelOf(p) === level
  const managers = d.managers.filter(ok)
  const sups = d.supervisors.filter(ok)
  const ops = d.operation.filter(ok)
  return (
    <section className="rounded-xl border border-t-4 border-t-softblue bg-card shadow-sm" aria-label={d.name}>
      <header className="flex items-start justify-between gap-2 p-4 pb-3">
        <div className="min-w-0">
          <h3 className="font-heading text-base font-semibold leading-tight">{d.name}</h3>
          <div className="text-xs text-muted-foreground">{DEPT_TH[d.name]}</div>
        </div>
      </header>
      <div className="space-y-2 px-4">
        {managers.slice(0, 1).map((m) => (
          <PersonRow key={m.id} p={m} ctx={ctx} tone="manager" />
        ))}
        {managers.length > 1 && (
          <div className="ml-5 space-y-2 border-l-2 pl-3">
            {managers.slice(1).map((m) => (
              <PersonRow key={m.id} p={m} ctx={ctx} tone="manager" />
            ))}
          </div>
        )}
        {managers.length === 0 && level === 'all' && <div className="rounded-lg border border-dashed p-2 text-xs text-muted-foreground">ยังไม่มีผู้จัดการแผนก</div>}
        {sups.length > 0 && (
          <div className="ml-5 space-y-2 border-l-2 pl-3">
            {sups.map((s) => (
              <PersonRow key={s.id} p={s} ctx={ctx} tone="supervisor" />
            ))}
          </div>
        )}
      </div>
      <div className="mt-3 rounded-b-xl border-t bg-surface">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-h-11 w-full items-center justify-between px-4 py-2 text-sm font-medium text-primary"
        >
          <span className="flex items-center gap-2">
            <Users className="size-4" />
            Operation / ทีมงาน ({ops.length} คน)
          </span>
          {open ? <ChevronUp className="size-5" /> : <ChevronDown className="size-5" />}
        </button>
        {open && (
          <div className="space-y-1 px-3 pb-3">
            {ops.length === 0 && <div className="px-1 py-2 text-xs text-muted-foreground">ไม่มีพนักงาน</div>}
            {ops.map((o) => (
              <PersonRow key={o.id} p={o} ctx={ctx} tone="operation" />
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

function ExecCard({ p, label, accent, ctx }: { p: OrgPerson | null; label: string; accent: 'gold' | 'navy'; ctx: Ctx }) {
  const hit = !!p && personMatches(p, ctx.q)
  return (
    <div
      className={cn(
        'w-full rounded-xl border border-t-4 bg-card p-3 shadow-sm md:w-72',
        accent === 'gold' ? 'border-t-gold' : 'border-t-navy',
        hit && 'ring-2 ring-accent',
      )}
    >
      {p ? (
        <div className="flex items-center gap-3">
          <PersonAvatar p={p} size="size-12" onZoom={ctx.onZoom} />
          <button type="button" onClick={() => ctx.onOpen(p)} className="min-h-11 min-w-0 flex-1 text-left">
            <span className="block truncate font-heading text-sm font-semibold">{p.full_name}</span>
            <span className="block truncate text-xs text-muted-foreground">{p.position}</span>
            <span className="mt-0.5 inline-block rounded-full bg-secondary/60 px-2 text-[11px] font-semibold text-primary">{label}</span>
          </button>
        </div>
      ) : (
        <div className="py-2 text-center text-sm text-muted-foreground">ตำแหน่ง {label} ยังว่าง</div>
      )}
    </div>
  )
}

// ------------------------------------------------------------------ page
type DbRow = {
  id: string
  full_name: string
  nickname_th: string | null
  nickname_en: string | null
  position: string | null
  role_level: number
  department: string
  phone_ext: string | null
  email: string | null
  personal_email: string | null
  start_date: string | null
  manager_id: string | null
  avatar_path: string | null
  avatar_thumb_path: string | null
}

export default function OrgChart() {
  const { user } = useAuth()
  const [real, setReal] = useState<OrgPerson[] | null>(null)
  const [sample, setSample] = useState<boolean | null>(null)
  const [q, setQ] = useState('')
  const [dept, setDept] = useState('all')
  const [level, setLevel] = useState<LevelFilter>('all')
  const [expandAll, setExpandAll] = useState(false)
  const [overrides, setOverrides] = useState<Record<string, boolean>>({})
  const [selected, setSelected] = useState<OrgPerson | null>(null)
  const [zoom, setZoom] = useState<OrgPerson | null>(null)

  const admin = !!user && canManageProfiles(user)

  useEffect(() => {
    supabase
      .from('profiles')
      .select('id, full_name, nickname_th, nickname_en, position, role_level, department, phone_ext, email, personal_email, start_date, manager_id, avatar_path, avatar_thumb_path')
      .order('full_name')
      .then(({ data }) => {
        const rows = (data as DbRow[] | null) ?? []
        setReal(
          rows.map((r) => ({
            id: r.id,
            full_name: r.full_name,
            nickname: r.nickname_th || r.nickname_en || '',
            position: r.position ?? '',
            role_level: r.role_level as RoleLevel,
            department: r.department,
            ext: r.phone_ext,
            email: r.email,
            personal_email: r.personal_email,
            start_date: r.start_date,
            manager_id: r.manager_id,
            avatar_path: r.avatar_path,
            avatar_thumb_path: r.avatar_thumb_path,
          })),
        )
      })
  }, [])

  // Until the real org is filled in (no Owner / GM yet), start on the sample data so the chart is never empty.
  const realHasOrg = !!real && real.some((p) => /owner|general manager/i.test(p.position))
  const useSample = sample ?? !realHasOrg
  const people = useSample ? MOCK_PEOPLE : (real ?? [])
  const tree = useMemo(() => buildOrg(people), [people])

  const ctx: Ctx = { q, onOpen: setSelected, onZoom: setZoom }
  const canSeePersonal = (p: OrgPerson) => !!user && (user.role <= 3 || user.id === p.id)

  const levelOk = (p: OrgPerson) => level === 'all' || levelOf(p) === level
  const filtering = q.trim() !== '' || level !== 'all'
  const visible = tree.depts.filter((d) => {
    if (dept !== 'all' && d.name !== dept) return false
    if (!filtering) return true
    return [...d.managers, ...d.supervisors, ...d.operation].some((p) => levelOk(p) && (q.trim() === '' || personMatches(p, q)))
  })

  const autoOpen = (d: DeptNode) => level === 'operation' || (q.trim() !== '' && d.operation.some((p) => personMatches(p, q)))
  const isOpen = (d: DeptNode) => overrides[d.name] ?? (autoOpen(d) || expandAll)
  const toggle = (d: DeptNode) => setOverrides((o) => ({ ...o, [d.name]: !isOpen(d) }))
  const allOpen = visible.length > 0 && visible.every(isOpen)
  const toggleAll = () => {
    setOverrides({})
    setExpandAll(!allOpen)
  }

  const showChart = level === 'all' || level === 'exec'
  const gmP = tree.exec[0].person
  const omE = tree.exec[1]
  const fcE = tree.exec[2]

  return (
    <div>
      <PageHeader
        title="ผังองค์กร"
        description="โครงสร้างองค์กร Owner/MD → GM → OM & FC → ผู้จัดการแผนก → Supervisor → Operation"
        actions={
          admin && (
            <Button variant="outline" size="sm" onClick={() => setSample(!useSample)}>
              {useSample ? 'ใช้ข้อมูลจริง' : 'ดูข้อมูลตัวอย่าง'}
            </Button>
          )
        }
      />
      {useSample && (
        <div className="mb-4 rounded-lg border border-accent bg-accent/15 px-3 py-2 text-sm">
          กำลังแสดง<b>ข้อมูลตัวอย่าง</b> ({MOCK_PEOPLE.length} คน) — เมื่อกรอกตำแหน่ง Owner / GM ในโปรไฟล์พนักงาน ผังจะเปลี่ยนเป็นข้อมูลจริงอัตโนมัติ
        </div>
      )}

      {/* toolbar */}
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 shadow-sm">
        <div className="relative min-w-60 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ค้นหาชื่อ / ชื่อเล่น / ตำแหน่ง" className="h-11 pl-9" aria-label="ค้นหา" />
        </div>
        <select aria-label="แผนก" value={dept} onChange={(e) => setDept(e.target.value)} className="h-11 rounded-md border border-input bg-card px-3 text-sm">
          <option value="all">แผนก: ทั้งหมด</option>
          {ORG_DEPARTMENTS.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
        <select aria-label="ระดับ" value={level} onChange={(e) => setLevel(e.target.value as LevelFilter)} className="h-11 rounded-md border border-input bg-card px-3 text-sm">
          {LEVEL_FILTERS.map((l) => (
            <option key={l.value} value={l.value}>
              {l.value === 'all' ? 'ระดับ: All Levels' : l.label}
            </option>
          ))}
        </select>
        <Button className="h-11" onClick={toggleAll}>
          {allOpen ? <ChevronsDownUp className="size-4" /> : <ChevronsUpDown className="size-4" />}
          {allOpen ? 'Collapse All' : 'Expand All'}
        </Button>
        <span className="inline-flex h-11 items-center gap-2 rounded-md bg-accent/25 px-3 font-heading text-sm font-medium text-amber-900">
          <Users className="size-4" />
          Total: {people.length} Staff
        </span>
      </div>

      {/* legend */}
      <div className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5"><i className="h-1 w-5 rounded bg-gold" />Owner</span>
        <span className="flex items-center gap-1.5"><i className="h-1 w-5 rounded bg-navy" />Executive Office</span>
        <span className="flex items-center gap-1.5"><i className="h-1 w-5 rounded bg-softblue" />Department Manager</span>
        <span className="flex items-center gap-1.5"><span className="rounded-full bg-secondary/60 px-1.5 text-[10px] font-semibold text-primary">SUP</span>Supervisor</span>
        <span className="flex items-center gap-1.5"><i className="h-3 w-5 rounded border bg-surface" />Operation (พับเก็บได้)</span>
      </div>

      {/* top chart */}
      {showChart && (
        <div className="mb-8 overflow-x-auto rounded-xl border bg-card p-4 shadow-sm md:p-8">
          {/* desktop: connector lines  Owner/MD -> GM -> OM & FC */}
          <div className="mx-auto hidden w-fit flex-col items-center md:flex">
            <div className="flex gap-10">
              {(tree.owners.length ? tree.owners : [null]).map((o, i) => (
                <ExecCard key={o?.id ?? i} p={o} label="Owner / MD" accent="gold" ctx={ctx} />
              ))}
            </div>
            {tree.owners.length > 1 ? (
              <div className="relative h-7" style={{ width: tree.owners.length * 288 + (tree.owners.length - 1) * 40 }}>
                <div className="absolute top-0 left-36 h-3.5 w-0.5 bg-softblue" />
                <div className="absolute top-0 right-36 h-3.5 w-0.5 bg-softblue" />
                <div className="absolute top-3.5 right-36 left-36 h-0.5 bg-softblue" />
                <div className="absolute top-3.5 left-1/2 h-3.5 w-0.5 -translate-x-1/2 bg-softblue" />
              </div>
            ) : (
              <div className="h-7 w-0.5 bg-softblue" />
            )}
            <ExecCard p={gmP} label="GM" accent="navy" ctx={ctx} />
            <div className="h-7 w-0.5 bg-softblue" />
            <div className="relative" style={{ width: 616 }}>
              <div className="absolute top-0 h-0.5 bg-softblue" style={{ left: 144, right: 144 }} />
              <div className="flex gap-10 pt-6">
                {[omE, fcE].map((e) => (
                  <div key={e.line} className="relative">
                    <div className="absolute -top-6 left-1/2 h-6 w-0.5 -translate-x-1/2 bg-softblue" />
                    <ExecCard p={e.person} label={e.line} accent="navy" ctx={ctx} />
                  </div>
                ))}
              </div>
            </div>
          </div>
          {/* mobile: indented tree */}
          <div className="md:hidden">
            <div className="space-y-3">
              {(tree.owners.length ? tree.owners : [null]).map((o, i) => (
                <ExecCard key={o?.id ?? i} p={o} label="Owner / MD" accent="gold" ctx={ctx} />
              ))}
            </div>
            <div className="ml-4 border-l-2 border-softblue pt-3 pl-4">
              <ExecCard p={gmP} label="GM" accent="navy" ctx={ctx} />
              <div className="ml-4 space-y-3 border-l-2 border-softblue pt-3 pl-4">
                <ExecCard p={omE.person} label="OM" accent="navy" ctx={ctx} />
                <ExecCard p={fcE.person} label="FC" accent="navy" ctx={ctx} />
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="mb-3 flex items-baseline gap-3">
        <h2 className="text-lg">แผนกทั้งหมด ({visible.length})</h2>
        <span className="text-xs text-muted-foreground">หัวหน้าแผนกทุกแผนกขึ้นตรงกับ GM</span>
      </div>
      {visible.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">ไม่พบข้อมูลที่ตรงกับเงื่อนไข</div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2 2xl:grid-cols-3">
          {visible.map((d) => (
            <DeptCard key={d.name} d={d} ctx={ctx} level={level} open={isOpen(d)} onToggle={() => toggle(d)} />
          ))}
        </div>
      )}
      <div className="h-40" />

      {selected && (
        <ProfileDrawer
          p={selected}
          tree={tree}
          canSeePersonal={canSeePersonal(selected)}
          onClose={() => setSelected(null)}
          onZoom={setZoom}
          onOpen={setSelected}
        />
      )}
      {zoom && <Lightbox p={zoom} onClose={() => setZoom(null)} />}
    </div>
  )
}
