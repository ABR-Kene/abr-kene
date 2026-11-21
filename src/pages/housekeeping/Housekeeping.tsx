import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { MessageCircle, Radio } from 'lucide-react'

import LineFlexPreview from '@/components/LineFlexPreview'
import type { LinePreviewData } from '@/components/LineFlexPreview'
import PageHeader from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/context/AuthContext'
import { ROOM_STATES, roomState } from '@/data/housekeeping'
import { fmtDateTime } from '@/lib/format'
import { allowedRoomStatuses } from '@/lib/access'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import type { RoomState, RoomStatusRow } from '@/types/db'

const SELECT = '*, updater:profiles!updated_by(full_name)'

export default function Housekeeping() {
  const { user } = useAuth()
  const [rooms, setRooms] = useState<RoomStatusRow[]>([])
  const [filter, setFilter] = useState<RoomState | 'all'>('all')
  const [zone, setZone] = useState<'all' | 'room' | 'public_area'>('all')
  const [selected, setSelected] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [preview, setPreview] = useState<LinePreviewData | null>(null)
  const [live, setLive] = useState(false)

  const load = useCallback(async () => {
    const { data } = await supabase.from('room_status').select(SELECT).order('sort_order').order('room_no')
    setRooms((data as RoomStatusRow[]) ?? [])
  }, [])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
    // Real-time: any change to a room refreshes every open screen.
    const ch = supabase
      .channel('room_status_live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_status' }, () => load())
      .subscribe((s) => setLive(s === 'SUBSCRIBED'))
    return () => {
      void supabase.removeChannel(ch)
    }
  }, [load])

  const counts = useMemo(() => {
    const c: Record<RoomState, number> = { clean: 0, dirty: 0, inspect: 0, out_of_order: 0 }
    for (const r of rooms) if (zone === 'all' || r.kind === zone) c[r.status]++
    return c
  }, [rooms, zone])

  const totals = useMemo(
    () => ({ room: rooms.filter((r) => r.kind === 'room').length, public_area: rooms.filter((r) => r.kind === 'public_area').length }),
    [rooms],
  )

  const floors = useMemo(() => {
    const map = new Map<number, RoomStatusRow[]>()
    for (const r of rooms) {
      if (r.kind !== 'room' || zone === 'public_area') continue
      if (filter !== 'all' && r.status !== filter) continue
      const f = r.floor ?? 0
      map.set(f, [...(map.get(f) ?? []), r])
    }
    return [...map.entries()].sort((a, b) => a[0] - b[0])
  }, [rooms, filter, zone])

  const publicAreas = useMemo(
    () => (zone === 'room' ? [] : rooms.filter((r) => r.kind === 'public_area' && (filter === 'all' || r.status === filter))),
    [rooms, filter, zone],
  )

  if (!user) return null
  const sel = rooms.find((r) => r.room_no === selected)
  const selName = sel ? (sel.kind === 'public_area' ? (sel.name ?? sel.room_no) : `ห้อง ${sel.room_no}`) : ''
  const options = sel ? allowedRoomStatuses(user, sel.status) : []

  async function change(to: RoomState) {
    if (!user || !sel) return
    if (to === 'out_of_order' && !note.trim()) return void toast.error('กรุณาระบุเหตุผลที่ปิดห้อง (Out of Order)')
    const { error } = await supabase
      .from('room_status')
      .update({ status: to, note: note.trim() || null, updated_by: user.id, updated_at: new Date().toISOString() })
      .eq('room_no', sel.room_no)
    if (error) return void toast.error('อัปเดตไม่สำเร็จ', { description: error.message })
    toast.success(`${selName} → ${roomState(to).label.split(' ')[0]}`)
    setPreview({
      to: 'กลุ่ม LINE ฟรอนต์ออฟฟิศ และ แม่บ้าน',
      groupKey: 'housekeeping',
      title: `🛏️ ${selName} เปลี่ยนสถานะ`,
      rows: [
        { label: 'จาก → เป็น', value: `${roomState(sel.status).label.split(' ')[0]} → ${roomState(to).label.split(' ')[0]}` },
        { label: 'โดย', value: user.name },
        ...(note.trim() ? [{ label: 'หมายเหตุ', value: note.trim() }] : []),
      ],
    })
    setNote('')
    load()
  }

  function summaryToLine() {
    setPreview({
      to: 'กลุ่ม LINE ฟรอนต์ออฟฟิศ และ แม่บ้าน',
      groupKey: 'housekeeping',
      title: '📊 สรุปสถานะห้องพัก',
      rows: [
        ...ROOM_STATES.map((s) => ({ label: s.label.split(' ')[0], value: `${counts[s.value]} ห้อง` })),
        { label: 'ห้องรอทำความสะอาด', value: rooms.filter((r) => r.status === 'dirty').map((r) => r.room_no).slice(0, 12).join(', ') || '-' },
      ],
      button: 'เปิดผังห้อง',
    })
  }

  return (
    <div>
      <PageHeader
        title="Housekeeping"
        description="สถานะห้องพักแบบเรียลไทม์ ทุกเครื่องเห็นการเปลี่ยนแปลงทันที"
        actions={
          <div className="flex items-center gap-2">
            <span className={cn('flex items-center gap-1.5 text-xs', live ? 'text-emerald-700' : 'text-muted-foreground')}>
              <Radio className="size-3.5" /> {live ? 'Real-time เชื่อมต่อแล้ว' : 'กำลังเชื่อมต่อ…'}
            </span>
            <Button variant="outline" size="sm" onClick={summaryToLine}>
              <MessageCircle /> ส่งสรุปเข้า LINE
            </Button>
          </div>
        }
      />

      <div className="mb-4 inline-flex max-w-full overflow-x-auto rounded-lg border bg-card p-1">
        {(
          [
            ['all', `ทั้งหมด (${totals.room + totals.public_area})`],
            ['room', `ห้องพัก (${totals.room})`],
            ['public_area', `Public Area Zone (${totals.public_area})`],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setZone(k)}
            className={cn(
              'whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
              zone === k ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={cn('rounded-xl border bg-card p-3 text-left', filter === 'all' && 'ring-2 ring-primary')}
        >
          <p className="text-xs text-muted-foreground">ทั้งหมด</p>
          <p className="font-heading text-2xl text-primary">{zone === 'all' ? rooms.length : zone === 'room' ? totals.room : totals.public_area}</p>
        </button>
        {ROOM_STATES.map((s) => (
          <button
            key={s.value}
            type="button"
            onClick={() => setFilter(filter === s.value ? 'all' : s.value)}
            className={cn('rounded-xl border p-3 text-left', s.tile, filter === s.value && 'ring-2 ring-primary')}
          >
            <p className="text-xs">{s.label.split(' ')[0]}</p>
            <p className="font-heading text-2xl">{counts[s.value]}</p>
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {publicAreas.length > 0 && (
            <Card className="py-3">
              <CardHeader className="pb-0">
                <CardTitle className="text-sm text-muted-foreground">Public Area Zone</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {publicAreas.map((r) => (
                    <button
                      key={r.room_no}
                      type="button"
                      onClick={() => {
                        setSelected(r.room_no)
                        setNote(r.note ?? '')
                      }}
                      className={cn(
                        'rounded-lg border px-2 py-3 text-left transition-shadow hover:shadow',
                        roomState(r.status).tile,
                        selected === r.room_no && 'ring-2 ring-primary',
                      )}
                      title={`${roomState(r.status).label}${r.note ? ` – ${r.note}` : ''}`}
                    >
                      <span className="block text-sm font-semibold leading-tight">{r.name}</span>
                      <span className="mt-1 block text-[11px] leading-none">{roomState(r.status).label.split(' ')[0]}</span>
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
          {floors.map(([floor, list]) => (
            <Card key={floor} className="py-3">
              <CardHeader className="pb-0">
                <CardTitle className="text-sm text-muted-foreground">ชั้น {floor}</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 xl:grid-cols-8">
                  {list.map((r) => (
                    <button
                      key={r.room_no}
                      type="button"
                      onClick={() => {
                        setSelected(r.room_no)
                        setNote(r.note ?? '')
                      }}
                      className={cn(
                        'rounded-lg border px-1 py-2 text-center transition-shadow hover:shadow',
                        roomState(r.status).tile,
                        selected === r.room_no && 'ring-2 ring-primary',
                      )}
                      title={`${roomState(r.status).label}${r.note ? ` – ${r.note}` : ''}`}
                    >
                      <span className="block font-heading text-base font-semibold leading-none">{r.room_no}</span>
                      <span className="mt-1 block truncate text-[10px] leading-none">{roomState(r.status).label.split(' ')[0]}</span>
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
          {floors.length === 0 && publicAreas.length === 0 && <p className="py-10 text-center text-muted-foreground">ไม่มีห้องในสถานะนี้</p>}
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{sel ? selName : 'เลือกห้อง / พื้นที่'}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {!sel && <p className="text-sm text-muted-foreground">แตะห้องหรือพื้นที่ส่วนกลางในผังเพื่อดูรายละเอียดและเปลี่ยนสถานะ</p>}
              {sel && (
                <>
                  <p className="flex items-center gap-2 text-sm">
                    <span className={cn('size-2.5 rounded-full', roomState(sel.status).dot)} />
                    {roomState(sel.status).label}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    อัปเดตล่าสุด {fmtDateTime(sel.updated_at)}
                    {sel.updater?.full_name ? ` โดย ${sel.updater.full_name}` : ''}
                  </p>
                  {options.length > 0 ? (
                    <>
                      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="หมายเหตุ (จำเป็นเมื่อปิดห้อง)" />
                      <div className="grid grid-cols-2 gap-2">
                        {options.map((o) => (
                          <Button key={o} variant={o === 'clean' ? 'default' : 'outline'} size="sm" onClick={() => change(o)}>
                            {roomState(o).label.split(' ')[0]}
                          </Button>
                        ))}
                      </div>
                    </>
                  ) : (
                    <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                      สิทธิ์ของคุณไม่สามารถเปลี่ยนสถานะห้องนี้ได้ (Clean ต้อง Supervisor ขึ้นไปเป็นผู้ตรวจ)
                    </p>
                  )}
                  {sel.note && <p className="text-sm">หมายเหตุ: {sel.note}</p>}
                </>
              )}
            </CardContent>
          </Card>
          {preview && <LineFlexPreview data={preview} onClose={() => setPreview(null)} />}
        </div>
      </div>
    </div>
  )
}
