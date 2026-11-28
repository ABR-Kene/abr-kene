import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, CheckCircle2, FileText, Pencil } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import { appliesTo, canEditSop, deptLabel, statusFor } from '@/data/sop'
import type { SopCourse, SopSignoff } from '@/data/sop'
import { fmtDMYHM } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { parseVideoUrl } from '@/utils/videoParser'
import SopForm from './SopForm'

export default function SopPlayer() {
  const { id } = useParams()
  const { user } = useAuth()
  const [course, setCourse] = useState<SopCourse | null>(null)
  const [signoffs, setSignoffs] = useState<SopSignoff[]>([])
  const [missing, setMissing] = useState(false)
  const [answers, setAnswers] = useState<Record<number, number>>({})
  const [ack, setAck] = useState(false)
  const [ticked, setTicked] = useState<Record<number, boolean>>({})
  const [saving, setSaving] = useState(false)
  const [editing, setEditing] = useState(false)

  const load = useCallback(async () => {
    if (!id || !user) return
    const [c, s] = await Promise.all([
      supabase.from('sop_courses').select('*').eq('id', id).maybeSingle(),
      supabase.from('sop_signoffs').select('*').eq('course_id', id).eq('employee_id', user.id),
    ])
    if (!c.data) return setMissing(true)
    setCourse(c.data as SopCourse)
    setSignoffs((s.data as SopSignoff[]) ?? [])
  }, [id, user])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  const video = useMemo(() => (course ? parseVideoUrl(course.video_url) : null), [course])
  // Reset the quiz when the course version changes.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAnswers({})
    setAck(false)
  }, [course?.rev])

  if (!user) return null
  if (missing) return <p className="py-10 text-center text-sm text-muted-foreground">ไม่พบหลักสูตร SOP นี้</p>
  if (!course) return <p className="py-10 text-center text-sm text-muted-foreground">กำลังโหลด…</p>

  const { status, last } = statusFor(course, signoffs)
  const quizOk = course.quiz.every((q, i) => answers[i] === q.answer)
  const canSign = status !== 'ok' && quizOk && ack

  async function sign() {
    if (!user || !course) return
    setSaving(true)
    const { error } = await supabase.from('sop_signoffs').insert({
      course_id: course.id,
      employee_id: user.id,
      sop_code: course.code,
      sop_version: course.rev,
      method: 'self',
    })
    setSaving(false)
    if (error) return void toast.error('บันทึกไม่สำเร็จ', { description: error.message })
    toast.success('ยืนยันผ่านการอบรม SOP แล้ว')
    load()
  }

  async function openPdf() {
    if (!course?.pdf_document_id) return
    const { data: doc } = await supabase.from('documents').select('asset_id').eq('id', course.pdf_document_id).maybeSingle()
    const assetId = (doc as { asset_id: string | null } | null)?.asset_id
    if (!assetId) return void toast.error('เอกสารนี้ยังไม่มีไฟล์แนบ')
    const { data: asset } = await supabase.from('file_assets').select('file_path, original_name').eq('id', assetId).maybeSingle()
    const a = asset as { file_path: string; original_name: string | null } | null
    if (!a) return void toast.error('ไม่พบไฟล์เอกสาร')
    const { data, error } = await supabase.storage.from('files').createSignedUrl(a.file_path, 300)
    if (error || !data) return void toast.error('เปิดเอกสารไม่สำเร็จ', { description: error?.message })
    window.open(data.signedUrl, '_blank', 'noopener')
  }

  const wasPassedOld = status === 'redo' && last
  return (
    <div>
      <Link to="/sop" className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-primary">
        <ArrowLeft className="size-4" />
        กลับคลังวิดีโอ SOP
      </Link>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-muted-foreground">
          {course.code} | {course.rev}
        </span>
        {course.departments.map((d) => (
          <Badge key={d} variant="secondary">
            {deptLabel(d)}
          </Badge>
        ))}
        {course.mandatory && <Badge className="border-transparent bg-accent/30 text-amber-900">บังคับ (Mandatory)</Badge>}
        {canEditSop(user, course) && (
          <Button variant="outline" size="sm" className="ml-auto" onClick={() => setEditing(true)}>
            <Pencil className="size-4" />
            แก้ไข
          </Button>
        )}
      </div>
      <h1 className="mt-1 text-xl sm:text-2xl">{course.title}</h1>

      {wasPassedOld && (
        <div className="mt-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <b>มีอัปเดตเป็น {course.rev}</b> — คุณเคยผ่าน {last.sop_version} เมื่อ {fmtDMYHM(last.signed_at)} กรุณาดูวิดีโอและยืนยันรับทราบใหม่
        </div>
      )}
      {status === 'ok' && last && (
        <div className="mt-3 flex items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          <CheckCircle2 className="size-4" />
          ผ่านแล้ว ({last.sop_version}) เมื่อ {fmtDMYHM(last.signed_at)}
          {last.method === 'manual' && ' · ติ๊กผ่านโดยหัวหน้างาน'}
        </div>
      )}
      {!appliesTo(course, user.department) && (
        <p className="mt-2 text-xs text-muted-foreground">หลักสูตรนี้ไม่ได้กำหนดให้แผนกของคุณ (เรียนเพิ่มเติมได้)</p>
      )}

      <div className="mt-5 flex flex-wrap items-start gap-6">
        <div className="min-w-0 flex-[1_1_480px]">
          {video ? (
            <div className="rounded-xl bg-[#0f1a36] p-3 sm:p-5">
              <div className={cn('mx-auto overflow-hidden rounded-lg bg-black', video.ratio === '9:16' ? 'aspect-[9/16] max-h-[560px]' : 'aspect-video w-full')}>
                <iframe src={video.embedUrl} title={course.title} className="size-full" allow="encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
              </div>
            </div>
          ) : (
            <div className="rounded-xl border bg-card p-6 text-center text-sm">
              ไม่สามารถฝังวิดีโอนี้ได้{' '}
              <a href={course.video_url} target="_blank" rel="noopener noreferrer" className="text-primary underline">
                เปิดดูที่ลิงก์ต้นทาง
              </a>
            </div>
          )}
          <p className="mt-2 text-xs text-muted-foreground">{video ? `${video.label} · ${video.ratio}` : ''}</p>
        </div>

        <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-5">
          <section className="rounded-xl border border-t-4 border-t-softblue bg-card p-5">
            <h2 className="text-base">เอกสารอ้างอิง SOP</h2>
            <p className="text-xs text-muted-foreground">ขั้นตอนสำคัญ (Key Steps)</p>
            <ol className="mt-3 space-y-2">
              {course.key_steps.map((s, i) => (
                <li key={i}>
                  <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed">
                    <input type="checkbox" checked={!!ticked[i]} onChange={(e) => setTicked((t) => ({ ...t, [i]: e.target.checked }))} className="mt-1 size-4 shrink-0 accent-[#253668]" />
                    <span className={cn(ticked[i] && 'text-muted-foreground line-through')}>
                      <b className="mr-1 text-primary">{i + 1}.</b>
                      {s}
                    </span>
                  </label>
                </li>
              ))}
              {course.key_steps.length === 0 && <li className="text-sm text-muted-foreground">ยังไม่มีสรุปขั้นตอน</li>}
            </ol>
            {course.pdf_document_id ? (
              <Button variant="outline" className="mt-4 h-11 w-full" onClick={openPdf}>
                <FileText className="size-4" />
                เปิดดูเอกสาร SOP ฉบับเต็ม (PDF)
              </Button>
            ) : (
              <p className="mt-4 text-xs text-muted-foreground">ยังไม่ได้แนบเอกสาร PDF (เชื่อมกับ Document Center ได้ในฟอร์มแก้ไข)</p>
            )}
          </section>

          <section className="rounded-xl border border-t-4 border-t-accent bg-card p-5">
            <h2 className="text-base">ยืนยันการผ่านเกณฑ์ SOP</h2>
            {course.quiz.length > 0 && (
              <p className="text-xs text-muted-foreground">Quick Quiz {course.quiz.length} ข้อ · ต้องตอบถูกทุกข้อก่อนกดยืนยัน</p>
            )}
            {course.quiz.map((q, i) => (
              <fieldset key={i} className="mt-4" disabled={status === 'ok'}>
                <legend className="text-sm font-medium">
                  {i + 1}. {q.q}
                </legend>
                <div className="mt-2 space-y-1.5">
                  {q.options.map((o, k) => {
                    const picked = answers[i] === k
                    const right = picked && k === q.answer
                    const wrong = picked && k !== q.answer
                    return (
                      <label
                        key={k}
                        className={cn(
                          'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 text-sm',
                          right && 'border-emerald-400 bg-emerald-50',
                          wrong && 'border-red-300 bg-red-50',
                        )}
                      >
                        <input type="radio" name={`q-${i}`} checked={picked} onChange={() => setAnswers((a) => ({ ...a, [i]: k }))} className="size-4 accent-[#253668]" />
                        {o}
                      </label>
                    )
                  })}
                </div>
                {answers[i] !== undefined && (
                  <p className={cn('mt-1 text-xs font-semibold', answers[i] === q.answer ? 'text-emerald-700' : 'text-red-600')}>
                    {answers[i] === q.answer ? '✓ ถูกต้อง' : 'ยังไม่ถูกต้อง ลองดูวิดีโออีกครั้ง'}
                  </p>
                )}
              </fieldset>
            ))}

            {status !== 'ok' && (
              <>
                <label className="mt-4 flex min-h-11 cursor-pointer items-start gap-2.5 text-sm leading-relaxed">
                  <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} className="mt-1 size-5 shrink-0 accent-[#253668]" />
                  ข้าพเจ้าได้ศึกษาสื่อวิดีโอและเข้าใจขั้นตอนปฏิบัติงานตามมาตรฐาน SOP เวอร์ชันนี้แล้ว
                </label>
                <Button className="mt-3 h-12 w-full" disabled={!canSign || saving} onClick={sign}>
                  {saving ? 'กำลังบันทึก…' : 'ยืนยันผ่านการอบรม SOP'}
                </Button>
                <p className="mt-1.5 text-center text-xs text-muted-foreground">ระบบบันทึกรหัสพนักงาน, SOP, {course.rev} และวันเวลา</p>
              </>
            )}
          </section>
        </div>
      </div>

      {editing && (
        <SopForm
          course={course}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setEditing(false)
            load()
          }}
        />
      )}
    </div>
  )
}
