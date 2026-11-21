import { cn } from '@/lib/utils'
import type { ShiftType } from '@/types/db'

export default function ShiftChip({
  type,
  code,
  className,
}: {
  type?: ShiftType
  code: string
  className?: string
}) {
  return (
    <span
      className={cn('inline-flex items-center justify-center rounded-md px-1.5 py-0.5 text-xs font-semibold', className)}
      style={{ backgroundColor: type?.color ?? '#e5e7eb', color: type?.text_color ?? '#374151' }}
    >
      {code}
    </span>
  )
}
