import { useCallback, useEffect, useState } from 'react'

import { isoDate } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { DEFAULT_LEAVE_CONFIG, computeAnnualLeave, parseLeaveConfig, pickRule } from '@/utils/leaveCalculator'
import type { AnnualBalance, LeaveConfig } from '@/utils/leaveCalculator'

export async function fetchLeaveConfig(): Promise<LeaveConfig> {
  const { data } = await supabase.from('app_settings').select('value').eq('key', 'annual_leave_rules').maybeSingle()
  return parseLeaveConfig((data as { value: string } | null)?.value)
}

export interface AnnualLeaveInfo {
  balance: AnnualBalance
  loading: boolean
  reload: () => void
}

interface LeaveRow {
  start_date: string
  days: number
  status: 'approved' | 'pending'
}

/** Annual-leave balance (accrued / approved used / pending / available) for one employee as of today. */
export function useAnnualLeave(employeeId: string | undefined): AnnualLeaveInfo {
  const [balance, setBalance] = useState<AnnualBalance>({ status: 'missing', message: '' })
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)
  const reload = useCallback(() => setTick((t) => t + 1), [])

  useEffect(() => {
    if (!employeeId) return
    Promise.all([
      supabase.from('profiles').select('start_date, role_level, position, custom_annual_quota').eq('id', employeeId).maybeSingle(),
      supabase.from('leave_requests').select('start_date, days, status').eq('employee_id', employeeId).eq('leave_type', 'annual').in('status', ['approved', 'pending']),
      fetchLeaveConfig(),
    ]).then(([p, l, cfg]) => {
      const prof = p.data as { start_date: string | null; role_level: number; position: string | null; custom_annual_quota: number | null } | null
      const rows = (l.data as LeaveRow[]) ?? []
      const config = cfg ?? DEFAULT_LEAVE_CONFIG
      setBalance(
        computeAnnualLeave({
          startDate: prof?.start_date ?? null,
          today: isoDate(),
          customQuota: prof?.custom_annual_quota == null ? null : Number(prof.custom_annual_quota),
          rule: prof ? pickRule(config, prof.role_level, prof.position) : null,
          carryCap: config.carryCap,
          approved: rows.filter((r) => r.status === 'approved').map((r) => ({ date: r.start_date, days: Number(r.days) })),
          pendingDays: rows.filter((r) => r.status === 'pending').reduce((s, r) => s + Number(r.days), 0),
        }),
      )
      setLoading(false)
    })
  }, [employeeId, tick])

  return { balance, loading, reload }
}
