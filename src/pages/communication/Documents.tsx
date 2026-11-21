import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import { Download, FilePlus2, FileText, Paperclip, Receipt, Trash2, Upload } from 'lucide-react'

import PageHeader from '@/components/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/context/AuthContext'
import { fmtDate } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import type { DocumentCategory, DocumentItem } from '@/types/db'

const CATEGORY: Record<DocumentCategory, string> = {
  sop: 'SOP',
  form: 'ฟอร์มทั่วไป',
  evaluation: 'แบบประเมิน',
  finance: 'ฟอร์มเบิกเงิน',
  tax_invoice: 'ใบกำกับภาษีเต็มรูป',
  other: 'อื่นๆ',
}

const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png'

function formatSize(bytes: number | null | undefined) {
  if (!bytes) return ''
  return bytes > 1_000_000 ? `${(bytes / 1_000_000).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`
}

async function uploadToFiles(file: File, docId: string, uploadedBy: string) {
  const ext = (file.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '')
  const file_path = `documents/${crypto.randomUUID()}.${ext}`
  const up = await supabase.storage.from('files').upload(file_path, file, { contentType: file.type || undefined })
  if (up.error) throw up.error
  const { data, error } = await supabase
    .from('file_assets')
    .insert({
      bucket: 'files',
      file_path,
      original_name: file.name,
      mime_type: file.type || null,
      size_bytes: file.size,
      ref_table: 'documents',
      ref_id: docId,
      uploaded_by: uploadedBy,
    })
    .select('id')
    .single()
  if (error || !data) throw error ?? new Error('บันทึกข้อมูลไฟล์ไม่สำเร็จ')
  const link = await supabase.from('documents').update({ asset_id: data.id }).eq('id', docId)
  if (link.error) throw link.error
}

interface StaffRow {
  id: string
  full_name: string
  department: string
  can_issue_tax_invoice: boolean
}

export default function Documents() {
  const { user } = useAuth()
  const [docs, setDocs] = useState<DocumentItem[]>([])
  const [filter, setFilter] = useState<'all' | DocumentCategory>('all')
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [staff, setStaff] = useState<StaffRow[]>([])
  const [me, setMe] = useState<boolean | null>(null)

  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<DocumentCategory>('form')
  const [description, setDescription] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [saving, setSaving] = useState(false)

  const attachRef = useRef<HTMLInputElement>(null)
  const [attachFor, setAttachFor] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data } = await supabase
      .from('documents')
      .select('*, asset:file_assets!asset_id(file_path, original_name, size_bytes, mime_type)')
      .order('category')
      .order('title')
    setDocs((data as DocumentItem[]) ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  const isAdmin = user?.role === 1
  useEffect(() => {
    if (!user) return
    supabase
      .from('profiles')
      .select('can_issue_tax_invoice')
      .eq('id', user.id)
      .maybeSingle()
      .then(({ data }) => setMe(data ? Boolean((data as { can_issue_tax_invoice: boolean }).can_issue_tax_invoice) : null))
    if (isAdmin) {
      supabase
        .from('profiles')
        .select('id, full_name, department, can_issue_tax_invoice')
        .order('department')
        .order('full_name')
        .limit(100)
        .then(({ data }) => setStaff((data as StaffRow[]) ?? []))
    }
  }, [user, isAdmin])

  if (!user) return null
  const canUpload = user.role <= 3 || user.department === 'Human Resource' || user.department === 'Accounting'
  const visible = filter === 'all' ? docs : docs.filter((d) => d.category === filter)

  async function download(d: DocumentItem) {
    if (!d.asset) return
    const { data, error } = await supabase.storage
      .from('files')
      .createSignedUrl(d.asset.file_path, 60, { download: d.asset.original_name ?? true })
    if (error || !data) toast.error('ดาวน์โหลดไม่สำเร็จ', { description: error?.message })
    else window.open(data.signedUrl, '_blank', 'noopener')
  }

  async function create(e: React.FormEvent) {
    e.preventDefault()
    if (!user) return
    setSaving(true)
    try {
      const { data, error } = await supabase
        .from('documents')
        .insert({ title: title.trim(), category, description: description.trim() || null, created_by: user.id })
        .select('id')
        .single()
      if (error || !data) throw error ?? new Error('สร้างเอกสารไม่สำเร็จ')
      if (file) await uploadToFiles(file, data.id as string, user.id)
      toast.success('เพิ่มเอกสารแล้ว')
      setTitle('')
      setDescription('')
      setFile(null)
      setShowForm(false)
      load()
    } catch (err) {
      toast.error('เพิ่มเอกสารไม่สำเร็จ', { description: err instanceof Error ? err.message : String(err) })
    } finally {
      setSaving(false)
    }
  }

  async function attach(f: File | undefined) {
    if (!f || !attachFor || !user) return
    try {
      await uploadToFiles(f, attachFor, user.id)
      toast.success('แนบไฟล์แล้ว')
      load()
    } catch (err) {
      toast.error('แนบไฟล์ไม่สำเร็จ', { description: err instanceof Error ? err.message : String(err) })
    } finally {
      setAttachFor(null)
      if (attachRef.current) attachRef.current.value = ''
    }
  }

  async function remove(d: DocumentItem) {
    const { error } = await supabase.from('documents').delete().eq('id', d.id)
    if (error) {
      toast.error('ลบไม่สำเร็จ', { description: error.message })
      return
    }
    if (d.asset) await supabase.storage.from('files').remove([d.asset.file_path])
    toast.success('ลบเอกสารแล้ว')
    load()
  }

  async function toggleTax(s: StaffRow) {
    const { error } = await supabase.from('profiles').update({ can_issue_tax_invoice: !s.can_issue_tax_invoice }).eq('id', s.id)
    if (error) toast.error('บันทึกสิทธิ์ไม่สำเร็จ', { description: error.message })
    setStaff((rows) => rows.map((r) => (r.id === s.id ? { ...r, can_issue_tax_invoice: !s.can_issue_tax_invoice } : r)))
  }

  const filters: { key: 'all' | DocumentCategory; label: string }[] = [
    { key: 'all', label: 'ทั้งหมด' },
    ...(Object.keys(CATEGORY) as DocumentCategory[]).map((k) => ({ key: k, label: CATEGORY[k] })),
  ]

  return (
    <div>
      <PageHeader
        title="Document Center"
        description="ศูนย์รวมเอกสาร SOP และแบบฟอร์มสำหรับดาวน์โหลด"
        actions={
          canUpload &&
          !showForm && (
            <Button variant="accent" onClick={() => setShowForm(true)}>
              <FilePlus2 /> เพิ่มเอกสาร
            </Button>
          )
        }
      />

      <input ref={attachRef} type="file" accept={ACCEPT} className="hidden" onChange={(e) => attach(e.target.files?.[0])} />

      {showForm && (
        <Card className="mb-5">
          <CardHeader>
            <CardTitle className="text-base">เพิ่มเอกสารใหม่</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={create} className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="d-title">ชื่อเอกสาร</Label>
                <Input id="d-title" value={title} onChange={(e) => setTitle(e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label>หมวดหมู่</Label>
                <Select value={category} onValueChange={(v) => setCategory(v as DocumentCategory)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(CATEGORY) as DocumentCategory[]).map((k) => (
                      <SelectItem key={k} value={k}>
                        {CATEGORY[k]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="d-desc">รายละเอียด</Label>
                <Textarea id="d-desc" value={description} onChange={(e) => setDescription(e.target.value)} className="min-h-16" />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="d-file">ไฟล์ (PDF, Word, Excel, รูป ไม่เกิน 20 MB)</Label>
                <Input id="d-file" type="file" accept={ACCEPT} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </div>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <Button type="button" variant="ghost" onClick={() => setShowForm(false)} disabled={saving}>
                  ยกเลิก
                </Button>
                <Button type="submit" variant="accent" disabled={saving}>
                  <Upload /> {saving ? 'กำลังบันทึก...' : 'บันทึก'}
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

      <div className="grid gap-3 md:grid-cols-2">
        {visible.map((d) => (
          <Card key={d.id} className="gap-2">
            <CardContent className="space-y-3">
              <div className="flex items-start gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary/40 text-primary">
                  {d.category === 'tax_invoice' ? <Receipt className="size-5" /> : <FileText className="size-5" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-heading font-semibold text-primary">{d.title}</p>
                  {d.description && <p className="mt-0.5 text-sm text-muted-foreground">{d.description}</p>}
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <Badge variant="secondary">{CATEGORY[d.category]}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {fmtDate(d.created_at)}
                      {d.asset && ` · ${formatSize(d.asset.size_bytes)}`}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                {d.asset ? (
                  <Button size="sm" variant="accent" onClick={() => download(d)}>
                    <Download /> ดาวน์โหลด
                  </Button>
                ) : (
                  <>
                    <span className="text-sm text-muted-foreground">ยังไม่มีไฟล์แนบ</span>
                    {canUpload && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setAttachFor(d.id)
                          attachRef.current?.click()
                        }}
                      >
                        <Paperclip /> แนบไฟล์
                      </Button>
                    )}
                  </>
                )}
                {user.role <= 2 && (
                  <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => remove(d)}>
                    <Trash2 /> ลบ
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {!loading && visible.length === 0 && (
        <div className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">ยังไม่มีเอกสารในหมวดนี้</div>
      )}

      {/* ใบกำกับภาษี: จัดการสิทธิ์ */}
      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Receipt className="size-4 text-accent" /> สิทธิ์ออกใบกำกับภาษีเต็มรูป
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p className="text-muted-foreground">
            สิทธิ์ของคุณ:{' '}
            {me === null ? (
              '-'
            ) : me ? (
              <Badge variant="success">ออกใบกำกับภาษีได้</Badge>
            ) : (
              <Badge variant="outline">ไม่มีสิทธิ์ออกใบกำกับภาษี</Badge>
            )}
          </p>
          {isAdmin ? (
            <>
              <p className="text-muted-foreground">Admin กำหนดได้ว่าพนักงานคนไหนออกใบกำกับภาษีได้</p>
              <ul className="divide-y rounded-lg border">
                {staff.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="min-w-0">
                      <span className="block truncate">{s.full_name}</span>
                      <span className="text-xs text-muted-foreground">{s.department}</span>
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={s.can_issue_tax_invoice}
                      aria-label={`สิทธิ์ออกใบกำกับภาษีของ ${s.full_name}`}
                      onClick={() => toggleTax(s)}
                      className={cn(
                        'relative h-6 w-11 shrink-0 rounded-full transition-colors',
                        s.can_issue_tax_invoice ? 'bg-accent' : 'bg-muted-foreground/30',
                      )}
                    >
                      <span
                        className={cn(
                          'absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform',
                          s.can_issue_tax_invoice && 'translate-x-5',
                        )}
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-muted-foreground">การกำหนดสิทธิ์ทำได้โดย Admin เท่านั้น</p>
          )}
          <p className="text-xs text-muted-foreground">
            ฟอร์มออกใบกำกับภาษี (ชื่อบริษัท เลขผู้เสียภาษี ผู้ออก ส่งอีเมล/พิมพ์ PDF) จะทำเป็นโมดูลแยกในขั้นถัดไป
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
