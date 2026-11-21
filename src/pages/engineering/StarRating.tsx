import { Star } from 'lucide-react'

import { cn } from '@/lib/utils'

export default function StarRating({
  value,
  onChange,
  size = 'size-5',
}: {
  value: number
  onChange?: (v: number) => void
  size?: string
}) {
  return (
    <div className="inline-flex gap-0.5" role={onChange ? 'radiogroup' : 'img'} aria-label={`${value} จาก 5 ดาว`}>
      {[1, 2, 3, 4, 5].map((n) => {
        const star = <Star className={cn(size, n <= value ? 'fill-accent text-accent' : 'text-muted-foreground/40')} />
        return onChange ? (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={n === value}
            aria-label={`${n} ดาว`}
            onClick={() => onChange(n)}
            className="rounded p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {star}
          </button>
        ) : (
          <span key={n}>{star}</span>
        )
      })}
    </div>
  )
}
