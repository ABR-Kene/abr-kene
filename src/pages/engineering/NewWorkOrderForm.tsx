import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { ImagePlus, Send, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/context/AuthContext'
import { LOCATION_GROUPS, PRIORITY_META } from '@/data/engineering'
import { uploadImageWithThumbnail } from '@/lib/images'
import { supabase } from '@/lib/supabase'
import type { WorkOrderPriority } from '@/types/db'

const MAX_PHOTOS = 3

export default function NewWorkOrderForm({
  onCreated,
  onCancel,
}: {
  onCreated: (workOrderId: string) => void
  onCancel: () => void
}) {
  const { user } = useAuth()
  const [title, setTitle] = useState('')
  const [location, setLocation] = useState('')
  const [roomNo, setRoomNo] = useState('')
  const [priority, setPriority] = useState<WorkOrderPriority>('normal')
  const [description, setDescription] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [saving, setSaving] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  function pick(list: FileList | null) {
    if (!list) return
    const next = [...files, ...Array.from(list).filter((f) => f.type.startsWith('image/'))].slice(0, MAX_PHOTOS)
    setFiles(next)
    if (inputRef.current) inputRef.current.value = ''
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!user) return
    if (!location) {
      toast.error('กรุณาเลือกสถานที่')
      return
    }
    setSaving(true)
    try {
      const fullLocation = roomNo.trim() ? `${location} ห้อง ${roomNo.trim()}` : location
      const { data, error } = await supabase
        .from('work_orders')
        .insert({
          title: title.trim(),
          location: fullLocation,
          description: description.trim() || null,
          priority,
          requester_id: user.id,
        })
        .select('id')
        .single()
      if (error || !data) throw error ?? new Error('สร้างใบแจ้งซ่อมไม่สำเร็จ')
      const woId = data.id as string

      const failed: string[] = []
      for (const file of files) {
        try {
          const up = await uploadImageWithThumbnail(file, `work-orders/${woId}`)
          const { error: assetErr } = await supabase.from('file_assets').insert({
            bucket: 'images',
            file_path: up.file_path,
            thumbnail_path: up.thumbnail_path,
            original_name: up.original_name,
            mime_type: 'image/jpeg',
            size_bytes: up.size_bytes,
            ref_table: 'work_orders',
            ref_id: woId,
            uploaded_by: user.id,
          })
          if (assetErr) throw assetErr
        } catch {
          failed.push(file.name)
        }
      }
      if (failed.length) toast.warning('สร้างใบแจ้งซ่อมแล้ว แต่อัปโหลดรูปบางไฟล์ไม่สำเร็จ', { description: failed.join(', ') })
      else toast.success('แจ้งซ่อมเรียบร้อย')
      onCreated(woId)
    } catch (err) {
      toast.error('แจ้งซ่อมไม่สำเร็จ', { description: err instanceof Error ? err.message : String(err) })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="mb-5">
      <CardHeader>
        <CardTitle className="text-base">แจ้งซ่อมใหม่</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="wo-title">หัวข้อปัญหา</Label>
            <Input id="wo-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="เช่น แอร์ไม่เย็น, ก๊อกน้ำรั่ว" required />
          </div>

          <div className="space-y-2">
            <Label>สถานที่</Label>
            <Select value={location} onValueChange={setLocation}>
              <SelectTrigger>
                <SelectValue placeholder="เลือกสถานที่" />
              </SelectTrigger>
              <SelectContent>
                {LOCATION_GROUPS.map((g) => (
                  <SelectGroup key={g.group}>
                    <SelectLabel>{g.group}</SelectLabel>
                    {g.items.map((i) => (
                      <SelectItem key={i} value={i}>
                        {i}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="wo-room">เลขห้อง / จุดที่เสีย (ถ้ามี)</Label>
            <Input id="wo-room" value={roomNo} onChange={(e) => setRoomNo(e.target.value)} placeholder="เช่น 512" />
          </div>

          <div className="space-y-2">
            <Label>ความเร่งด่วน</Label>
            <Select value={priority} onValueChange={(v) => setPriority(v as WorkOrderPriority)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(PRIORITY_META) as WorkOrderPriority[]).map((p) => (
                  <SelectItem key={p} value={p}>
                    {PRIORITY_META[p].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="wo-desc">รายละเอียด</Label>
            <Textarea id="wo-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="อธิบายอาการหรือสิ่งที่พบ" />
          </div>

          <div className="space-y-2 sm:col-span-2">
            <Label>รูปภาพ (สูงสุด {MAX_PHOTOS} รูป)</Label>
            <div className="flex flex-wrap gap-3">
              {files.map((f, i) => (
                <div key={i} className="relative size-20 overflow-hidden rounded-lg border">
                  <img src={URL.createObjectURL(f)} alt={f.name} className="size-full object-cover" />
                  <button
                    type="button"
                    onClick={() => setFiles(files.filter((_, j) => j !== i))}
                    className="absolute top-0.5 right-0.5 rounded-full bg-black/60 p-0.5 text-white"
                    aria-label="ลบรูป"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ))}
              {files.length < MAX_PHOTOS && (
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="flex size-20 flex-col items-center justify-center gap-1 rounded-lg border border-dashed text-xs text-muted-foreground hover:bg-muted"
                >
                  <ImagePlus className="size-5" />
                  เพิ่มรูป
                </button>
              )}
            </div>
            <input ref={inputRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => pick(e.target.files)} />
            <p className="text-xs text-muted-foreground">ระบบย่อรูปและสร้าง thumbnail ให้อัตโนมัติก่อนอัปโหลด</p>
          </div>

          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="ghost" onClick={onCancel} disabled={saving}>
              ยกเลิก
            </Button>
            <Button type="submit" variant="accent" disabled={saving}>
              <Send /> {saving ? 'กำลังส่ง...' : 'ส่งใบแจ้งซ่อม'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
