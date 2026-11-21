import { useCallback, useEffect, useState } from 'react'

import { isoDate } from '@/lib/format'
import { annualLeaveState } from '@/lib/leaveCalc'
import type { AccrualMethod, AnnualLeaveState } from '@/lib/leaveCalc'
import { supabase } from '@/lib/supabase'

export interface AnnualLeaveInfo {
  state: AnnualLeaveState
  method: AccrualMethod
  /** Annual-leave days taken or pending, all time (unused days carry over). */
  used: number
  /** accrued - used, never negative; 0 when not eligible. */
  remaining: number
  loading: boolean
  reload: () => void
}

export async function fetchAccrualMethod(): Promise<AccrualMethod> {
  const { data } = await supabase.from('app_settings').select('value').eq('key', 'annual_leave_method').maybeSingle()
  return (data as { value: string } | null)?.value === 'daily' ? 'daily' : 'monthly'
}

/** Annual leave balance for one employee from the HR-maintained start date and full-year days. */
export function useAnnualLeave(employeeId: string | undefined): AnnualLeaveInfo {
  const [state, setState] = useState<AnnualLeaveState>({ status: 'missing', message: '' })
  const [method, setMethod] = useState<AccrualMethod>('monthly')
  const [used, setUsed] = useState(0)
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)

  const reload = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    if (!employeeId) return
    Promise.all([
      supabase.from('profiles').select('start_date, annual_leave_days').eq('id', employeeId).maybeSingle(),
      supabase.from('leave_requests').select('days').eq('employee_id', employeeId).eq('leave_type', 'annual').in('status', ['approved', 'pending']),
      fetchAccrualMethod(),
    ]).then(([p, l, m]) => {
      const prof = p.data as { start_date: string | null; annual_leave_days: number | null } | null
      setMethod(m)
      setState(annualLeaveState(prof?.start_date ?? null, prof?.annual_leave_days == null ? null : Number(prof.annual_leave_days), isoDate(), m))
      setUsed(((l.data as { days: number }[]) ?? []).reduce((s, r) => s + Number(r.days), 0))
      setLoading(false)
    })
  }, [employeeId, tick])

  const remaining = state.status === 'ok' ? Math.max(0, state.accrued - used) : 0
  return { state, method, used, remaining, loading, reload }
}
