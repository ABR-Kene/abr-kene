import { useEffect, useState } from 'react'

import { supabase } from '@/lib/supabase'
import type { ShiftType } from '@/types/db'

let cache: ShiftType[] | null = null

export function useShiftTypes() {
  const [types, setTypes] = useState<ShiftType[]>(cache ?? [])

  useEffect(() => {
    if (cache) return
    supabase
      .from('shift_types')
      .select('*')
      .order('sort_order')
      .then(({ data }) => {
        if (data && data.length) {
          cache = data as ShiftType[]
          setTypes(cache)
        }
      })
  }, [])

  const byCode = Object.fromEntries(types.map((t) => [t.code, t])) as Record<string, ShiftType | undefined>
  return { types, byCode }
}

export const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : '')
