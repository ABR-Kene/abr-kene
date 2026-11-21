import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { CheckCheck, Lock, Send, ShieldCheck, Trash2 } from 'lucide-react'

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
import {
  ACCESS_MATRIX,
  canAckHandover,
  canDeleteLog,
  canMarkRestricted,
  canResolveLog,
  canViewLogEntry,
  canWriteLog,
} from '@/lib/access'
import { fmtDateTime } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import type { LogbookEntry, LogbookShift, LogbookType } from '@/types/db'

const TYPE_LABEL: Record<LogbookType, string> = { event: 'เหตุการณ์', guest_request: 'คำขอแขก', handover: 'ส่งมอบกะ' }
const SHIFT_LABEL: Record<LogbookShift, string> = { morning: 'กะเช้า', afternoon: 'กะบ่าย', night: 'กะดึก' }
const SELECT =
  '*, author:profiles!created_by(full_name, department), resolver:profiles!resolved_by(full_name), acker:profiles!ack_by(full_name)'

function currentShift(): LogbookShift {
  const h = Number(new Date().toLocaleTimeString('en-GB', { hour: '2-digit', hour12: false, timeZone: 'Asia/Bangkok' }).slice(0, 2))
  return h >= 7 && h < 15 ? 'morning' : h >= 15 && h < 23 ? 'afternoon' : 'night'
}

export default function DigitalLogbook() {
  const { user } = useAuth()
  const [entries, setEntries] = useState<LogbookEntry[]>([])
  const [filter, setFilter] = useState<'all' | LogbookType | 'open'>('all')
  const [preview, setPreview] = useState<LinePreviewData | null>(null)
  const [showMatrix, setShowMatrix] = useState(false)

  const [type, setType] = useState<LogbookType>('event')
  const [shift, setShift] = useState<LogbookShift>(currentShift())
  const [room, setRoom] = useState('')
  const [guest, setGuest] = useState('')
  const [content, setContent] = useState('')
  const [restricted, setRestricted] = useState(false)
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    const { data } = await supabase.from('logbook_entries').select(SELECT).order('created_at', { ascending: false }).limit(200)
    setEntries((data as LogbookEntry[]) ?? [])
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  const visible = useMemo(() => {
    if (!user) return []
    return entries
      .filter((e) => canViewLogEntry(user, e))
      .filter((e) => (filter === 'all' ? true : filter === 'open' ? e.status === 'open' && e.entry_type === 'guest_request' : e.entry_type === filter))
  }, [entries, user, filter])

  if (!user) return null
  const hidden = entries.length - entries.filter((e) => canViewLogEntry(user, e)).length
  const mayWrite = canWriteLog(user)

  async function add(e: React.FormEvent) {
    e.preventDefault()
    if (!user || !content.trim()) return
    setSaving(true)
    const { error } = await supabase.from('logbook_entries').insert({
      shift,
      entry_type: type,
      content: content.trim(),
      room_no: room.trim() || null,
      guest_name: guest.trim() || null,
      department: 'Front Office',
      restricted: restricted && canMarkRestricted(user),
      created_by: user.id,
    })
    setSaving(false)
    if (error) return void toast.error('บันทึกไม่สำเร็จ', { description: error.message })
    toast.success('บันทึกลง Logbook แล้ว')
    if (type === 'handover') {
      setPreview({
        to: 'กลุ่ม LINE ฟรอนต์ออฟฟิศ',
        title: `📒 ส่งมอบกะ (${SHIFT_LABEL[shift]})`,
        rows: [
          { label: 'โดย', value: user.name },
          { label: 'รายละเอียด', value: content.trim().slice(0, 120) },
        ],
      })
    }
    setContent('')
    setRoom('')
    setGuest('')
    setRestricted(false)
    load()
  }

  async function patch(id: string, values: Record<string, unknown>, msg: string) {
    const { error } = await supabase.from('logbook_entries').update(values).eq('id', id)
    if (error) return void toast.error('บันทึกไม่สำเร็จ', { description: error.message })
    toast.success(msg)
    load()
  }

  async function remove(id: string) {
    const { error } = await supabase.from('logbook_entries').delete().eq('id', id)
    if (error) return void toast.error('ลบไม่สำเร็จ', { description: error.message })
    toast.success('ลบบันทึกแล้ว')
    load()
  }

  const openRequests = entries.filter((e) => e.entry_type === 'guest_request' && e.status === 'open' && canViewLogEntry(user, e)).length

  return (
    <div>
      <PageHeader
        title="Digital Logbook"
        description="สมุดบันทึกส่งมอบกะ เหตุการณ์ และคำขอของแขก พร้อมควบคุมสิทธิ์การเข้าถึงตามระดับ"
        actions={
          <Button variant="outline" size="sm" onClick={() => setShowMatrix((v) => !v)}>
            <ShieldCheck /> สิทธิ์การเข้าถึง
          </Button>
        }
      />

      {showMatrix && (
        <Card className="mb-4">
          <CardHeader>
            <CardTitle className="text-base">ตารางสิทธิ์ Digital Logbook</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y text-sm">
              {ACCESS_MATRIX.map((r) => (
                <div key={r.action} className="grid gap-1 py-2 sm:grid-cols-3">
                  <dt className="font-medium">{r.action}</dt>
                  <dd className="text-muted-foreground sm:col-span-2">{r.who}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-2 text-xs text-muted-foreground">
              หมายเหตุ: ขณะนี้บังคับสิทธิ์ที่หน้าจอ ยังไม่ได้บังคับที่ฐานข้อมูล (RLS) ต้องทำพร้อมระบบล็อกอินจริงก่อนใช้ข้อมูลจริง
            </p>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          <div className="inline-flex max-w-full overflow-x-auto rounded-lg border bg-card p-1">
            {(
              [
                ['all', 'ทั้งหมด'],
                ['handover', 'ส่งมอบกะ'],
                ['event', 'เหตุการณ์'],
                ['guest_request', 'คำขอแขก'],
                ['open', `คำขอค้าง (${openRequests})`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={cn(
                  'whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                  filter === k ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {visible.map((e) => (
            <Card key={e.id} className="gap-2 py-3">
              <CardContent className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={e.entry_type === 'guest_request' ? 'warning' : e.entry_type === 'handover' ? 'secondary' : 'outline'}>
                    {TYPE_LABEL[e.entry_type]}
                  </Badge>
                  <Badge variant="outline">{SHIFT_LABEL[e.shift]}</Badge>
                  {e.room_no && <Badge variant="outline">ห้อง {e.room_no}</Badge>}
                  {e.restricted && (
                    <Badge variant="destructive" className="gap-1">
                      <Lock className="size-3" /> จำกัดสิทธิ์
                    </Badge>
                  )}
                  {e.entry_type === 'guest_request' && <Badge variant={e.status === 'done' ? 'success' : 'warning'}>{e.status === 'done' ? 'ปิดงานแล้ว' : 'รอดำเนินการ'}</Badge>}
                  <span className="ml-auto text-xs text-muted-foreground">{fmtDateTime(e.created_at)}</span>
                </div>
                <p className="whitespace-pre-wrap text-sm">{e.content}</p>
                {e.guest_name && <p className="text-xs text-muted-foreground">แขก: {e.guest_name}</p>}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-muted-foreground">โดย {e.author?.full_name ?? '-'}</span>
                  {e.entry_type === 'handover' &&
                    (e.ack_at ? (
                      <span className="flex items-center gap-1 text-xs text-emerald-700">
                        <CheckCheck className="size-3.5" /> {e.acker?.full_name} รับทราบ {fmtDateTime(e.ack_at)}
                      </span>
                    ) : (
                      canAckHandover(user, e) && (
                        <Button size="sm" variant="outline" onClick={() => patch(e.id, { ack_by: user.id, ack_at: new Date().toISOString() }, 'รับทราบการส่งมอบแล้ว')}>
                          <CheckCheck /> รับทราบ
                        </Button>
                      )
                    ))}
                  {e.entry_type === 'guest_request' && canResolveLog(user) && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        patch(
                          e.id,
                          e.status === 'open'
                            ? { status: 'done', resolved_by: user.id, resolved_at: new Date().toISOString() }
                            : { status: 'open', resolved_by: null, resolved_at: null },
                          e.status === 'open' ? 'ปิดงานแล้ว' : 'เปิดงานอีกครั้ง',
                        )
                      }
                    >
                      {e.status === 'open' ? 'ปิดงาน' : 'เปิดอีกครั้ง'}
                    </Button>
                  )}
                  {canDeleteLog(user, e) && (
                    <Button size="icon" variant="ghost" className="ml-auto size-7" onClick={() => remove(e.id)} aria-label="ลบ">
                      <Trash2 className="size-4" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
          {visible.length === 0 && <p className="py-10 text-center text-muted-foreground">ยังไม่มีบันทึก</p>}
          {hidden > 0 && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Lock className="size-3.5" /> มี {hidden} รายการที่ซ่อนไว้ตามสิทธิ์ของคุณ
            </p>
          )}
        </div>

        <div className="space-y-4 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">เพิ่มบันทึก</CardTitle>
            </CardHeader>
            <CardContent>
              {!mayWrite ? (
                <p className="text-sm text-muted-foreground">เฉพาะพนักงาน Front Office และผู้บริหารเท่านั้นที่เขียนบันทึกได้</p>
              ) : (
                <form onSubmit={add} className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label>ประเภท</Label>
                    <Select value={type} onValueChange={(v) => setType(v as LogbookType)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(TYPE_LABEL) as LogbookType[]).map((t) => (
                          <SelectItem key={t} value={t}>
                            {TYPE_LABEL[t]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>กะ</Label>
                    <Select value={shift} onValueChange={(v) => setShift(v as LogbookShift)}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(SHIFT_LABEL) as LogbookShift[]).map((s) => (
                          <SelectItem key={s} value={s}>
                            {SHIFT_LABEL[s]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="lb-room">ห้อง (ถ้ามี)</Label>
                    <Input id="lb-room" value={room} onChange={(e) => setRoom(e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="lb-guest">ชื่อแขก (ถ้ามี)</Label>
                    <Input id="lb-guest" value={guest} onChange={(e) => setGuest(e.target.value)} />
                  </div>
                  <div className="space-y-2 sm:col-span-2">
                    <Label htmlFor="lb-content">รายละเอียด</Label>
                    <Textarea id="lb-content" value={content} onChange={(e) => setContent(e.target.value)} className="min-h-24" required />
                  </div>
                  {canMarkRestricted(user) && (
                    <label className="flex items-center gap-2 text-sm sm:col-span-2">
                      <input type="checkbox" checked={restricted} onChange={(e) => setRestricted(e.target.checked)} className="size-4" />
                      <Lock className="size-3.5" /> จำกัดสิทธิ์ (เห็นเฉพาะ Manager ขึ้นไป)
                    </label>
                  )}
                  <div className="flex justify-end sm:col-span-2">
                    <Button type="submit" variant="accent" disabled={saving}>
                      <Send /> {saving ? 'กำลังบันทึก...' : 'บันทึก'}
                    </Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>
          {preview && <LineFlexPreview data={preview} onClose={() => setPreview(null)} />}
        </div>
      </div>
    </div>
  )
}
