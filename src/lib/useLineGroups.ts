import { useCallback, useEffect, useState } from 'react'

import { supabase } from '@/lib/supabase'

export interface LineGroup {
  slot: number
  key: string
  label: string
  group_id: string | null
  updated_at: string
}

export type LineGroupKey = 'engineer' | 'housekeeping' | 'all_staff'

let cache: LineGroup[] | null = null
const listeners = new Set<(g: LineGroup[]) => void>()

async function fetchGroups() {
  const { data } = await supabase.from('line_groups').select('*').order('slot')
  cache = (data as LineGroup[]) ?? []
  listeners.forEach((l) => l(cache!))
  return cache
}

/** LINE GroupIDs configured by Admin (slot 1 Engineer, 2 HouseKeeping, 3 AllStaff). */
export function useLineGroups() {
  const [groups, setGroups] = useState<LineGroup[]>(cache ?? [])

  useEffect(() => {
    listeners.add(setGroups)
    if (!cache) void fetchGroups()
    return () => {
      listeners.delete(setGroups)
    }
  }, [])

  const reload = useCallback(() => fetchGroups(), [])
  const byKey = (k: string) => groups.find((g) => g.key === k)
  return { groups, byKey, reload }
}

/** LINE group IDs look like "C" followed by 32 hex characters. */
export const isValidLineGroupId = (v: string) => /^C[0-9a-f]{32}$/i.test(v)
