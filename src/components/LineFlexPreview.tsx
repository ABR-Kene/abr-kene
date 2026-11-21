import { MessageCircle, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { useLineGroups } from '@/lib/useLineGroups'
import type { LineGroupKey } from '@/lib/useLineGroups'

export interface LinePreviewData {
  /** Who in LINE receives it, e.g. "กลุ่ม LINE: หัวหน้าแผนก" */
  to: string
  /** Which configured LINE group (Admin > ตั้งค่าระบบ) this message targets. */
  groupKey?: LineGroupKey
  title: string
  rows: { label: string; value: string }[]
  button?: string
  /** Webhook payload that would be POSTed to n8n. */
  payload?: unknown
}

/** Visual simulation of a LINE Flex Message. Nothing is actually sent. */
export default function LineFlexPreview({
  data,
  onClose,
}: {
  data: LinePreviewData
  onClose?: () => void
}) {
  const { byKey } = useLineGroups()
  const group = data.groupKey ? byKey(data.groupKey) : undefined
  return (
    <div className="rounded-xl border border-dashed bg-card p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-medium">
          <MessageCircle className="size-4 text-[#06C755]" />
          จำลองแจ้งเตือน LINE (ยังไม่ส่งจริง)
        </p>
        {onClose && (
          <Button variant="ghost" size="icon" className="size-7" onClick={onClose} aria-label="ปิด">
            <X />
          </Button>
        )}
      </div>
      <p className="mb-2 text-xs text-muted-foreground">ถึง: {data.to}</p>
      {data.groupKey && (
        <p className="mb-2 text-xs text-muted-foreground">
          GroupID ({group?.label ?? data.groupKey}):{' '}
          {group?.group_id ? <code className="rounded bg-muted px-1">{group.group_id.slice(0, 5)}…{group.group_id.slice(-4)}</code> : <span className="text-amber-700">ยังไม่ได้ตั้งค่า (Admin ตั้งได้ที่เมนู ตั้งค่าระบบ)</span>}
        </p>
      )}

      <div className="max-w-xs overflow-hidden rounded-2xl border bg-white shadow-sm">
        <div className="bg-[#06C755] px-4 py-2.5 text-sm font-semibold text-white">{data.title}</div>
        <dl className="space-y-1.5 px-4 py-3 text-sm text-gray-800">
          {data.rows.map((r) => (
            <div key={r.label} className="flex gap-2">
              <dt className="w-20 shrink-0 text-gray-500">{r.label}</dt>
              <dd className="min-w-0 break-words">{r.value}</dd>
            </div>
          ))}
        </dl>
        {data.button && (
          <div className="border-t px-4 py-2.5 text-center text-sm font-medium text-[#06C755]">{data.button}</div>
        )}
      </div>

      {data.payload !== undefined && (
        <details className="mt-3">
          <summary className="cursor-pointer text-xs text-muted-foreground">
            ดู payload ที่จะส่งไป n8n Webhook
          </summary>
          <pre className="mt-2 max-h-48 overflow-auto rounded-md bg-muted p-3 text-xs">
            {JSON.stringify(data.groupKey ? { line_group_id: group?.group_id ?? null, ...(data.payload as object) } : data.payload, null, 2)}
          </pre>
        </details>
      )}
    </div>
  )
}
