import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Pin, Plus, Send, Trash2 } from 'lucide-react'

import LineFlexPreview from '@/components/LineFlexPreview'
import type { LinePreviewData } from '@/components/LineFlexPreview'
import PageHeader from '@/components/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/context/AuthContext'
import { fmtDateTime } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import type { Notice, NoticeCategory } from '@/types/db'

const CATEGORY: Record<NoticeCategory, { label: string; variant: 'secondary' | 'default' | 'accent' | 'destructive' }> = {
  general: { label: 'ข่าวทั่วไป', variant: 'secondary' },
  policy: { label: 'นโยบาย', variant: 'default' },
  promotion: { label: 'โปรโมชั่น', variant: 'accent' },
  urgent: { label: 'เร่งด่วน', variant: 'destructive' },
}

type Filter = 'all' | NoticeCategory

export default function Notices() {
  const { user } = useAuth()
  const [items, setItems] = useState<Notice[]>([])
  const [filter, setFilter] = useState<Filter>('all')
  const [open, setOpen] = useState<string | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [loading, setLoading] = useState(true)

  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [category, setCategory] = useState<NoticeCategory>('general')
  const [pinned, setPinned] = useState(false)
  const [linePreview, setLinePreview] = useState<LinePreviewData | null>(null)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('notices')
      .select('*, author:profiles!created_by(full_name, department)')
      .order('pinned', { ascending: false })
      .order('published_at', { ascending: false })
      .limit(100)
    setItems((data as Notice[]) ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  if (!user) return null
  // Executives, managers, and HR can publish; Admin/Exec can remove anything.
  const canPublish = user.role <= 3 || user.department === 'Human Resource'
  const visible = filter === 'all' ? items : items.filter((n) => n.category === filter)

  function lineFor(n: { title: string; body: string; category: NoticeCategory }, by: string): LinePreviewData {
    return {
      to: 'กลุ่ม LINE พนักงานทุกแผนก (AllStaff)',
      groupKey: 'all_staff',
      title: `📢 ประกาศ: ${CATEGORY[n.category].label}`,
      rows: [
        { label: 'หัวข้อ', value: n.title },
        { label: 'รายละเอียด', value: n.body.length > 100 ? `${n.body.slice(0, 100)}…` : n.body },
        { label: 'โดย', value: by },
      ],
      button: 'อ่านประกาศ',
    }
  }

  async function publish(e: React.FormEvent) {
    e.preventDefault()
    if (!user) return
    setSaving(true)
    const { error } = await supabase.from('notices').insert({
      title: title.trim(),
      body: body.trim(),
      category,
      pinned,
      created_by: user.id,
    })
    setSaving(false)
    if (error) {
      toast.error('เผยแพร่ประกาศไม่สำเร็จ', { description: error.message })
      return
    }
    toast.success('เผยแพร่ประกาศแล้ว')
    setLinePreview(lineFor({ title: title.trim(), body: body.trim(), category }, user.name))
    setTitle('')
    setBody('')
    setPinned(false)
    setCategory('general')
    setShowForm(false)
    load()
  }

  async function togglePin(n: Notice) {
    const { error } = await supabase.from('notices').update({ pinned: !n.pinned }).eq('id', n.id)
    if (error) toast.error('ปักหมุดไม่สำเร็จ', { description: error.message })
    load()
  }

  async function remove(n: Notice) {
    const { error } = await supabase.from('notices').delete().eq('id', n.id)
    if (error) toast.error('ลบไม่สำเร็จ', { description: error.message })
    else toast.success('ลบประกาศแล้ว')
    load()
  }

  const filters: { key: Filter; label: string }[] = [
    { key: 'all', label: 'ทั้งหมด' },
    ...(Object.keys(CATEGORY) as NoticeCategory[]).map((k) => ({ key: k as Filter, label: CATEGORY[k].label })),
  ]

  return (
    <div>
      <PageHeader
        title="E-Notice Board"
        description="ประกาศข่าวสาร นโยบาย และโปรโมชั่นของโรงแรม"
        actions={
          canPublish &&
          !showForm && (
            <Button variant="accent" onClick={() => setShowForm(true)}>
              <Plus /> สร้างประกาศ
            </Button>
          )
        }
      />

      {linePreview && (
        <div className="mb-5 max-w-md">
          <LineFlexPreview data={linePreview} onClose={() => setLinePreview(null)} />
        </div>
      )}

      {showForm && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle className="text-base">ประกาศใหม่</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={publish} className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="n-title">หัวข้อ</Label>
                <Input id="n-title" value={title} onChange={(e) => setTitle(e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label>หมวดหมู่</Label>
                <Select value={category} onValueChange={(v) => setCategory(v as NoticeCategory)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(CATEGORY) as NoticeCategory[]).map((k) => (
                      <SelectItem key={k} value={k}>
                        {CATEGORY[k].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <label className="flex items-center gap-2 self-end pb-2 text-sm">
                <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} className="size-4 accent-[#cea449]" />
                ปักหมุดไว้บนสุด
              </label>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="n-body">เนื้อหา</Label>
                <Textarea id="n-body" value={body} onChange={(e) => setBody(e.target.value)} className="min-h-32" required />
              </div>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <Button type="button" variant="ghost" onClick={() => setShowForm(false)} disabled={saving}>
                  ยกเลิก
                </Button>
                <Button type="submit" variant="accent" disabled={saving}>
                  <Send /> {saving ? 'กำลังเผยแพร่...' : 'เผยแพร่'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {filters.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setFilter(f.key)}
            className={cn(
              'shrink-0 rounded-full border px-4 py-1.5 text-sm transition-colors',
              filter === f.key ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted',
            )}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {visible.map((n) => {
          const expanded = open === n.id
          const cat = CATEGORY[n.category]
          const canManage = user.role <= 2 || n.created_by === user.id
          return (
            <Card key={n.id} className={cn('gap-2', n.category === 'urgent' && 'border-destructive/50')}>
              <CardContent className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  {n.pinned && <Pin className="size-4 fill-accent text-accent" aria-label="ปักหมุด" />}
                  <Badge variant={cat.variant}>{cat.label}</Badge>
                  <span className="text-xs text-muted-foreground">{fmtDateTime(n.published_at)}</span>
                </div>
                <button type="button" onClick={() => setOpen(expanded ? null : n.id)} className="block w-full text-left">
                  <h3 className="font-heading text-base font-semibold text-primary">{n.title}</h3>
                  <p className={cn('mt-1 text-sm whitespace-pre-line text-foreground/80', !expanded && 'line-clamp-2')}>{n.body}</p>
                  <span className="mt-1 inline-block text-xs text-primary underline-offset-2 hover:underline">
                    {expanded ? 'ย่อ' : 'อ่านต่อ'}
                  </span>
                </button>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">
                    โดย {n.author?.full_name ?? '-'}
                    {n.author?.department && ` · ${n.author.department}`}
                  </p>
                  {canManage && (
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => setLinePreview(lineFor(n, n.author?.full_name ?? user.name))}>
                        <Send /> ส่ง LINE
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => togglePin(n)}>
                        <Pin /> {n.pinned ? 'เลิกปักหมุด' : 'ปักหมุด'}
                      </Button>
                      <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => remove(n)}>
                        <Trash2 /> ลบ
                      </Button>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )
        })}
        {!loading && visible.length === 0 && (
          <div className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">ยังไม่มีประกาศในหมวดนี้</div>
        )}
      </div>
    </div>
  )
}
