import { useEffect, useState } from 'react'

import { signedUrls } from '@/lib/images'
import { cn } from '@/lib/utils'

const cache = new Map<string, string>()

/** Round profile photo with an initial-letter fallback. `path` is a storage path in the images bucket. */
export default function Avatar({
  name,
  path,
  className,
}: {
  name: string
  path?: string | null
  className?: string
}) {
  const [url, setUrl] = useState<string | null>(path ? (cache.get(path) ?? null) : null)

  useEffect(() => {
    if (!path) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setUrl(null)
      return
    }
    if (cache.has(path)) {
      setUrl(cache.get(path)!)
      return
    }
    let cancelled = false
    signedUrls([path], 3000).then((m) => {
      if (m[path]) cache.set(path, m[path])
      if (!cancelled) setUrl(m[path] ?? null)
    })
    return () => {
      cancelled = true
    }
  }, [path])

  return url ? (
    <img src={url} alt={name} className={cn('size-9 shrink-0 rounded-full object-cover', className)} />
  ) : (
    <span
      className={cn(
        'flex size-9 shrink-0 items-center justify-center rounded-full bg-secondary font-heading text-sm font-semibold text-secondary-foreground',
        className,
      )}
    >
      {name.trim().slice(0, 1).toUpperCase()}
    </span>
  )
}
