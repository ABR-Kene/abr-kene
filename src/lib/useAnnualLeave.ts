import { useCallback, useEffect, useState } from 'react'

import { isoDate } from '@/lib/format'
import { annualLeaveState } from '@/lib/leaveCalc'
import type { AnnualLeaveState } from '@/lib/leaveCalc'
import { supabase } from '@/lib/supabase'

export interface AnnualLeaveInfo {
  state: AnnualLeaveState
  /** Approved + pending annual-leave days taken this calendar year. */
  used: number
  /** usable - used (never negative); 0 when not eligible. */
  remaining: number
  loading: boolean
  reload: () => void
}

/** Pro-rated annual leave for one employee, based on the HR-maintained start date and full-year days. */
export function useAnnualLeave(employeeId: string | undefined): AnnualLeaveInfo {
  const [state, setState] = useState<AnnualLeaveState>({ status: 'missing', message: '' })
  const [used, setUsed] = useState(0)
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)

  const reload = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    if (!employeeId) return
    const today = isoDate()
    const year = today.slice(0, 4)
    Promise.all([
      supabase.from('profiles').select('start_date, annual_leave_days').eq('id', employeeId).maybeSingle(),
      supabase
        .from('leave_requests')
        .select('days, status')
        .eq('employee_id', employeeId)
        .eq('leave_type', 'annual')
        .in('status', ['approved', 'pending'])
        .gte('start_date', `${year}-01-01`)
        .lte('start_date', `${year}-12-31`),
    ]).then(([p, l]) => {
      const prof = p.data as { start_date: string | null; annual_leave_days: number | null } | null
      setState(annualLeaveState(prof?.start_date ?? null, prof?.annual_leave_days == null ? null : Number(prof.annual_leave_days), today))
      setUsed(((l.data as { days: number }[]) ?? []).reduce((s, r) => s + Number(r.days), 0))
      setLoading(false)
    })
  }, [employeeId, tick])

  const remaining = state.status === 'ok' ? Math.max(0, state.usable - used) : 0
  return { state, used, remaining, loading, reload }
}
