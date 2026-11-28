import { useCallback, useEffect, useState } from 'react'

import PageHeader from '@/components/PageHeader'
import { useAuth } from '@/context/AuthContext'
import { canViewSopReport } from '@/data/sop'
import type { SopCourse, SopSignoff } from '@/data/sop'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import SopCompliance from './SopCompliance'
import type { Employee } from './SopCompliance'
import SopForm from './SopForm'
import SopLibrary from './SopLibrary'

export default function Sop() {
  const { user } = useAuth()
  const [tab, setTab] = useState<'lib' | 'rep'>('lib')
  const [courses, setCourses] = useState<SopCourse[]>([])
  const [signoffs, setSignoffs] = useState<SopSignoff[]>([])
  const [employees, setEmployees] = useState<Employee[]>([])
  const [startDate, setStartDate] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const report = !!user && canViewSopReport(user)

  const load = useCallback(async () => {
    if (!user) return
    const [c, s, me] = await Promise.all([
      supabase.from('sop_courses').select('*').order('code'),
      report
        ? supabase.from('sop_signoffs').select('*').limit(5000)
        : supabase.from('sop_signoffs').select('*').eq('employee_id', user.id),
      supabase.from('profiles').select('start_date').eq('id', user.id).maybeSingle(),
    ])
    setCourses((c.data as SopCourse[]) ?? [])
    setSignoffs((s.data as SopSignoff[]) ?? [])
    setStartDate((me.data as { start_date: string | null } | null)?.start_date ?? null)
    if (report) {
      const { data } = await supabase.from('profiles').select('id, full_name, department, position, start_date').order('full_name')
      setEmployees((data as Employee[]) ?? [])
    }
  }, [user, report])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  if (!user) return null
  const mine = signoffs.filter((s) => s.employee_id === user.id)

  return (
    <div>
      <PageHeader title="SOP Video Learning" description="เรียนรู้มาตรฐานการปฏิบัติงาน (SOP) ผ่านวิดีโอ พร้อมยืนยันการผ่านการอบรม" />
      {report && (
        <div className="mb-4 flex gap-1 rounded-lg bg-muted p-1 sm:w-fit" role="tablist">
          {(
            [
              ['lib', 'คลังวิดีโอ SOP'],
              ['rep', 'Compliance Dashboard'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={cn('min-h-10 flex-1 rounded-md px-4 text-sm font-medium', tab === k ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground')}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {tab === 'lib' || !report ? (
        <SopLibrary courses={courses} signoffs={mine} startDate={startDate} onAdd={() => setAdding(true)} />
      ) : (
        <SopCompliance courses={courses} employees={employees} signoffs={signoffs} onChanged={load} />
      )}
      {adding && (
        <SopForm
          course={null}
          onClose={() => setAdding(false)}
          onSaved={() => {
            setAdding(false)
            load()
          }}
        />
      )}
    </div>
  )
}
