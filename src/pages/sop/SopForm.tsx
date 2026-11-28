import { useEffect, useMemo, useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'

import Modal from '@/components/Modal'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useAuth } from '@/context/AuthContext'
import { SOP_DEPARTMENTS, bumpRev, canEditSop, deptLabel, revMajor } from '@/data/sop'
import type { QuizQuestion, SopCourse } from '@/data/sop'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { departmentScope } from '@/types'
import { parseVideoUrl } from '@/utils/videoParser'

interface DocOption {
  id: string
  title: string
}

const emptyQ = (): QuizQuestion => ({ q: '', options: ['', ''], answer: 0 })

export function VideoPreview({ url, className }: { url: string; className?: string }) {
  const v = useMemo(() => parseVideoUrl(url), [url])
  if (!url.trim()) return null
  if (!v) return <p className="text-xs text-destructive">ไม่รู้จักลิงก์นี้ — รองรับ YouTube (ปกติ / Shorts) และ TikTok ที่เป็นลิงก์เต็ม (มี /video/เลขไอดี)</p>
  return (
    <div className={cn('mx-auto w-full overflow-hidden rounded-lg bg-black', v.ratio === '9:16' ? 'aspect-[9/16] max-w-[200px]' : 'aspect-video', className)}>
      <iframe src={v.embedUrl} title="Preview" className="size-full" allow="encrypted-media; picture-in-picture" allowFullScreen loading="lazy" />
    </div>
  )
}

/** Add / edit a SOP video course (HR, Executive, Admin; managers for their own department). */
export default function SopForm({ course, onClose, onSaved }: { course: SopCourse | null; onClose: () => void; onSaved: () => void }) {
  const { user } = useAuth()
  const [code, setCode] = useState(course?.code ?? '')
  const [title, setTitle] = useState(course?.title ?? '')
  const [rev, setRev] = useState(course?.rev ?? 'Rev. 1.0')
  const [video, setVideo] = useState(course?.video_url ?? '')
  const [docId, setDocId] = useState(course?.pdf_document_id ?? '')
  const [depts, setDepts] = useState<string[]>(course?.departments ?? [])
  const [mandatory, setMandatory] = useState(course?.mandatory ?? false)
  const [steps, setSteps] = useState((course?.key_steps ?? []).join('\n'))
  const [quiz, setQuiz] = useState<QuizQuestion[]>(course?.quiz ?? [])
  const [docs, setDocs] = useState<DocOption[]>([])
  const [bump, setBump] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    supabase
      .from('documents')
      .select('id, title')
      .order('created_at', { ascending: false })
      .limit(200)
      .then(({ data }) => setDocs((data as DocOption[]) ?? []))
  }, [])

  if (!user) return null
  const manager = user.role === 3 && user.department !== 'Human Resource'
  const allowedDepts = manager ? departmentScope(user.department) : SOP_DEPARTMENTS
  const newRev = bump ? bumpRev(course?.rev ?? rev) : rev

  const toggleDept = (d: string) => setDepts((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]))
  const setQ = (i: number, patch: Partial<QuizQuestion>) => setQuiz((q) => q.map((x, j) => (j === i ? { ...x, ...patch } : x)))

  async function save() {
    if (!user) return
    const c = code.trim().toUpperCase()
    if (!/^SOP-[A-Z0-9]+-\d{3}$/.test(c)) return void toast.error('รหัส SOP ไม่ถูกต้อง', { description: 'รูปแบบ SOP-HK-002' })
    if (!title.trim()) return void toast.error('กรุณากรอกชื่อหลักสูตร')
    if (!parseVideoUrl(video)) return void toast.error('ลิงก์วิดีโอไม่ถูกต้อง', { description: 'รองรับ YouTube / Shorts / TikTok (ลิงก์เต็ม)' })
    if (depts.length === 0) return void toast.error('เลือกแผนกเป้าหมายอย่างน้อย 1 แผนก')
    if (!revMajor(newRev)) return void toast.error('เวอร์ชันไม่ถูกต้อง', { description: 'เช่น Rev. 1.0' })
    const cleanQuiz = quiz
      .map((q) => ({ ...q, q: q.q.trim(), options: q.options.map((o) => o.trim()).filter(Boolean) }))
      .filter((q) => q.q || q.options.length)
    for (const q of cleanQuiz) {
      if (!q.q || q.options.length < 2) return void toast.error('คำถามต้องมีโจทย์และตัวเลือกอย่างน้อย 2 ข้อ')
      if (q.answer >= q.options.length) q.answer = 0
    }
    const payload = {
      code: c,
      title: title.trim(),
      rev: newRev,
      video_url: video.trim(),
      pdf_document_id: docId || null,
      departments: depts,
      mandatory,
      key_steps: steps.split('\n').map((s) => s.trim()).filter(Boolean),
      quiz: cleanQuiz,
      updated_at: new Date().toISOString(),
    }
    if (course && !canEditSop(user, payload)) return void toast.error('ไม่มีสิทธิ์แก้ไข SOP ของแผนกนี้')
    setSaving(true)
    const { error } = course
      ? await supabase.from('sop_courses').update(payload).eq('id', course.id)
      : await supabase.from('sop_courses').insert({ ...payload, created_by: user.id })
    setSaving(false)
    if (error) return void toast.error(error.code === '23505' ? 'รหัส SOP นี้มีอยู่แล้ว' : 'บันทึกไม่สำเร็จ', { description: error.message })
    toast.success(bump ? `อัปเดตเป็น ${newRev} แล้ว — พนักงานต้องเรียนซ้ำ` : 'บันทึก SOP แล้ว')
    onSaved()
  }

  return (
    <Modal
      title={course ? 'แก้ไขสื่อ SOP' : 'เพิ่มสื่อ SOP'}
      description={course ? `${course.code} · เวอร์ชันปัจจุบัน ${course.rev}` : 'วิดีโอ YouTube / Shorts / TikTok พร้อมเอกสารและแบบทดสอบ'}
      onClose={onClose}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            ยกเลิก
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? 'กำลังบันทึก…' : 'บันทึก'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="sop-code">รหัส SOP</Label>
          <Input id="sop-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="SOP-HK-002" disabled={!!course} className="uppercase" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sop-rev">เวอร์ชัน</Label>
          <Input id="sop-rev" value={newRev} onChange={(e) => setRev(e.target.value)} disabled={!!course || bump} placeholder="Rev. 1.0" />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="sop-title">ชื่อหลักสูตร</Label>
          <Input id="sop-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="sop-video">ลิงก์วิดีโอ (YouTube / Shorts / TikTok)</Label>
          <Input id="sop-video" value={video} onChange={(e) => setVideo(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" inputMode="url" />
          <VideoPreview url={video} className="mt-2" />
        </div>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="sop-doc">เอกสาร SOP ฉบับเต็ม (PDF จาก Document Center)</Label>
          <select id="sop-doc" value={docId} onChange={(e) => setDocId(e.target.value)} className="h-9 w-full rounded-md border border-input bg-card px-3 text-sm">
            <option value="">— ไม่ระบุ —</option>
            {docs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">อัปโหลดไฟล์ได้ที่ Document Center ก่อน แล้วเลือกที่นี่</p>
        </div>

        <div className="sm:col-span-2">
          <Label>แผนกเป้าหมาย (เลือกได้หลายแผนก)</Label>
          <div className="mt-2 flex flex-wrap gap-2">
            {allowedDepts.map((d) => {
              const on = depts.includes(d)
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => toggleDept(d)}
                  aria-pressed={on}
                  className={cn('min-h-9 rounded-full border px-3 text-sm font-medium', on ? 'border-primary bg-primary text-primary-foreground' : 'bg-card')}
                >
                  {deptLabel(d)}
                </button>
              )
            })}
          </div>
          {manager && <p className="mt-1 text-xs text-muted-foreground">Manager สร้าง/แก้ SOP ได้เฉพาะแผนกของตัวเอง (All Staff ต้องเป็น HR / Executive)</p>}
        </div>

        <label className="flex items-center justify-between gap-3 rounded-lg border p-3 sm:col-span-2">
          <span>
            <span className="block text-sm font-medium">บังคับเรียน (Mandatory)</span>
            <span className="block text-xs text-muted-foreground">นับรวมในอัตราการผ่าน SOP ของแผนกที่เลือก</span>
          </span>
          <input type="checkbox" checked={mandatory} onChange={(e) => setMandatory(e.target.checked)} className="size-5 accent-[#253668]" />
        </label>

        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="sop-steps">ขั้นตอนสำคัญ (Key Steps) — บรรทัดละ 1 ข้อ</Label>
          <Textarea id="sop-steps" rows={5} value={steps} onChange={(e) => setSteps(e.target.value)} />
        </div>

        <div className="rounded-lg border p-3 sm:col-span-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-medium">Quick Quiz (ไม่บังคับ · 1-3 ข้อ)</div>
            <Button type="button" variant="outline" size="sm" disabled={quiz.length >= 3} onClick={() => setQuiz((q) => [...q, emptyQ()])}>
              <Plus className="size-4" />
              เพิ่มคำถาม
            </Button>
          </div>
          <div className="mt-3 space-y-3">
            {quiz.map((q, i) => (
              <div key={i} className="rounded-lg bg-surface p-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  ข้อ {i + 1}
                  <button type="button" aria-label="ลบคำถาม" className="flex size-9 items-center justify-center" onClick={() => setQuiz((x) => x.filter((_, j) => j !== i))}>
                    <Trash2 className="size-4" />
                  </button>
                </div>
                <Input value={q.q} onChange={(e) => setQ(i, { q: e.target.value })} placeholder="โจทย์" className="mt-1 bg-card" />
                <div className="mt-2 space-y-1.5">
                  {q.options.map((o, k) => (
                    <div key={k} className="flex items-center gap-2">
                      <input type="radio" name={`ans-${i}`} checked={q.answer === k} onChange={() => setQ(i, { answer: k })} aria-label="คำตอบที่ถูก" className="size-4 accent-[#253668]" />
                      <Input value={o} onChange={(e) => setQ(i, { options: q.options.map((x, j) => (j === k ? e.target.value : x)) })} placeholder={`ตัวเลือก ${k + 1}`} className="bg-card" />
                      <span className="w-16 shrink-0 text-xs font-semibold text-emerald-700">{q.answer === k ? '✓ ถูก' : ''}</span>
                    </div>
                  ))}
                  {q.options.length < 4 && (
                    <button type="button" className="text-xs text-primary underline" onClick={() => setQ(i, { options: [...q.options, ''] })}>
                      + เพิ่มตัวเลือก
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {course && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 sm:col-span-2">
            <div className="min-w-0 flex-1 basis-60 text-sm text-amber-900">
              <b>ระบบคุมเวอร์ชัน</b>
              <p className="mt-0.5 text-xs leading-relaxed">
                เปลี่ยนเป็น {bumpRev(course.rev)}: พนักงานที่ผ่านเวอร์ชันเก่าจะถูกตั้งเป็น "ต้องเรียนซ้ำ" และต้องกดยืนยันใหม่
              </p>
            </div>
            <Button type="button" variant={bump ? 'default' : 'accent'} onClick={() => setBump((b) => !b)}>
              {bump ? `จะอัปเดตเป็น ${bumpRev(course.rev)} (กดเพื่อยกเลิก)` : 'อัปเดตเวอร์ชัน SOP (Bump Version)'}
            </Button>
          </div>
        )}
      </div>
    </Modal>
  )
}
