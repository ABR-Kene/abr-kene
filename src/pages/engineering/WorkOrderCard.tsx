import { useState } from 'react'
import { toast } from 'sonner'
import { CheckCheck, MapPin, Send, Wrench } from 'lucide-react'

import LineFlexPreview from '@/components/LineFlexPreview'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/context/AuthContext'
import { PRIORITY_META, STATUS_META } from '@/data/engineering'
import { fmtDateTime } from '@/lib/format'
import { signedUrls } from '@/lib/images'
import { supabase } from '@/lib/supabase'
import type { FileAsset, WorkOrder } from '@/types/db'

import StarRating from './StarRating'

export default function WorkOrderCard({
  order,
  photos,
  thumbUrls,
  onChanged,
}: {
  order: WorkOrder
  photos: FileAsset[]
  thumbUrls: Record<string, string>
  onChanged: () => void
}) {
  const { user } = useAuth()
  const [showLine, setShowLine] = useState(false)
  const [rating, setRating] = useState(0)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)

  if (!user) return null
  const canManage = user.department === 'Engineer' || user.department === 'IT' || user.role <= 3
  const isRequester = order.requester_id === user.id
  const status = STATUS_META[order.status]
  const priority = PRIORITY_META[order.priority]

  async function setStatus(next: 'in_progress' | 'completed') {
    if (!user) return
    setBusy(true)
    const patch =
      next === 'in_progress'
        ? { status: next, assignee_id: user.id }
        : { status: next, completed_at: new Date().toISOString(), assignee_id: order.assignee_id ?? user.id }
    const { error } = await supabase.from('work_orders').update(patch).eq('id', order.id)
    setBusy(false)
    if (error) toast.error('อัปเดตสถานะไม่สำเร็จ', { description: error.message })
    else toast.success(next === 'in_progress' ? 'รับงานแล้ว' : 'ปิดงานแล้ว')
    onChanged()
  }

  async function submitRating() {
    if (rating < 1) {
      toast.error('กรุณาเลือกจำนวนดาว')
      return
    }
    setBusy(true)
    const { error } = await supabase
      .from('work_orders')
      .update({ rating, rating_comment: comment.trim() || null })
      .eq('id', order.id)
    setBusy(false)
    if (error) toast.error('บันทึกคะแนนไม่สำเร็จ', { description: error.message })
    else toast.success('ขอบคุณสำหรับการประเมิน')
    onChanged()
  }

  async function openOriginal(asset: FileAsset) {
    const url = (await signedUrls([asset.file_path]))[asset.file_path]
    if (url) window.open(url, '_blank', 'noopener')
    else toast.error('เปิดรูปไม่ได้')
  }

  const payload = {
    event: 'work_order.created',
    work_order_id: order.id,
    title: order.title,
    location: order.location,
    priority: order.priority,
    requester: order.requester?.full_name ?? null,
    created_at: order.created_at,
  }

  return (
    <Card className="gap-3">
      <CardContent className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="font-heading font-semibold text-primary">{order.title}</p>
            <p className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground">
              <MapPin className="size-3.5 shrink-0" /> {order.location}
            </p>
          </div>
          <div className="flex gap-1.5">
            <Badge variant={priority.variant}>{priority.label}</Badge>
            <Badge variant={status.variant}>{status.label}</Badge>
          </div>
        </div>

        {order.description && <p className="text-sm">{order.description}</p>}

        {photos.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {photos.map((p) => {
              const src = p.thumbnail_path ? thumbUrls[p.thumbnail_path] : undefined
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => openOriginal(p)}
                  className="size-20 overflow-hidden rounded-lg border bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label="เปิดรูปขนาดเต็ม"
                >
                  {src && <img src={src} alt={p.original_name ?? 'รูปแจ้งซ่อม'} className="size-full object-cover" loading="lazy" />}
                </button>
              )
            })}
          </div>
        )}

        <p className="text-xs text-muted-foreground">
          แจ้งโดย {order.requester?.full_name ?? '-'} ({order.requester?.department ?? '-'}) · {fmtDateTime(order.created_at)}
          {order.assignee && ` · ผู้รับงาน: ${order.assignee.full_name}`}
        </p>

        {order.rating ? (
          <div className="rounded-lg bg-muted/60 p-3">
            <div className="flex items-center gap-2">
              <StarRating value={order.rating} size="size-4" />
              <span className="text-sm text-muted-foreground">คะแนนความพึงพอใจ</span>
            </div>
            {order.rating_comment && <p className="mt-1 text-sm">{order.rating_comment}</p>}
          </div>
        ) : (
          order.status === 'completed' &&
          isRequester && (
            <div className="space-y-2 rounded-lg border border-accent/50 bg-accent/10 p-3">
              <p className="text-sm font-medium">ประเมินงานซ่อมนี้</p>
              <StarRating value={rating} onChange={setRating} size="size-6" />
              <Textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="ความเห็นเพิ่มเติม (ถ้ามี)"
                className="min-h-16"
              />
              <Button size="sm" variant="accent" onClick={submitRating} disabled={busy}>
                ส่งคะแนน
              </Button>
            </div>
          )
        )}

        <div className="flex flex-wrap gap-2">
          {canManage && order.status === 'pending' && (
            <Button size="sm" onClick={() => setStatus('in_progress')} disabled={busy}>
              <Wrench /> รับงาน
            </Button>
          )}
          {canManage && order.status === 'in_progress' && (
            <Button size="sm" variant="accent" onClick={() => setStatus('completed')} disabled={busy}>
              <CheckCheck /> ปิดงาน
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={() => setShowLine((v) => !v)}>
            <Send /> จำลองส่ง LINE (n8n)
          </Button>
        </div>

        {showLine && (
          <LineFlexPreview
            onClose={() => setShowLine(false)}
            data={{
              to: 'กลุ่ม LINE ช่างซ่อมบำรุง (ผ่าน n8n Webhook)',
              groupKey: 'engineer',
              title: '🔧 แจ้งซ่อมใหม่',
              rows: [
                { label: 'เรื่อง', value: order.title },
                { label: 'สถานที่', value: order.location },
                { label: 'ความเร่งด่วน', value: priority.label },
                { label: 'ผู้แจ้ง', value: order.requester?.full_name ?? '-' },
              ],
              button: 'รับงานนี้',
              payload,
            }}
          />
        )}
      </CardContent>
    </Card>
  )
}
