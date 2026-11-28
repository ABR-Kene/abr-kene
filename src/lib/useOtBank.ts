import { useCallback, useEffect, useState } from 'react'

import { supabase } from '@/lib/supabase'
import { otBalance } from '@/utils/otBank'
import type { OtBalance, OtType, OtStatus } from '@/utils/otBank'

export interface OtRow {
  id: string
  employee_id: string
  entry_type: OtType
  work_date: string
  start_time: string | null
  end_time: string | null
  full_day: boolean
  real_hours: number
  credited_hours: number
  reason: string | null
  status: OtStatus
  approver_id: string | null
  decided_at: string | null
  created_at: string
  approver?: { full_name: string } | null
  employee?: { full_name: string; department: string } | null
}

export const OT_SELECT = '*, approver:profiles!approver_id(full_name), employee:profiles!employee_id(full_name, department)'

/** OT Bank ledger + balance for one employee. `allowed` mirrors profiles.allow_ot_bank. */
export function useOtBank(employeeId: string | undefined) {
  const [allowed, setAllowed] = useState(false)
  const [entries, setEntries] = useState<OtRow[]>([])
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    if (!employeeId) return
    Promise.all([
      supabase.from('profiles').select('allow_ot_bank').eq('id', employeeId).maybeSingle(),
      supabase.from('ot_bank_entries').select(OT_SELECT).eq('employee_id', employeeId).order('work_date', { ascending: false }).order('created_at', { ascending: false }),
    ]).then(([p, e]) => {
      setAllowed(!!(p.data as { allow_ot_bank: boolean } | null)?.allow_ot_bank)
      setEntries((e.data as OtRow[]) ?? [])
      setLoading(false)
    })
  }, [employeeId, tick])

  const balance: OtBalance = otBalance(entries)
  return { allowed, entries, balance, loading, reload }
}
