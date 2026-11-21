import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Copy, FileText, Pencil, Plus } from 'lucide-react'

import PageHeader from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAuth } from '@/context/AuthContext'
import { BEO_STATUS, addDays, duplicateData, normalizeBeoData } from '@/data/beo'
import type { BeoDoc, BeoStatus } from '@/data/beo'
import { canEditBeo } from '@/lib/access'
import { fmtDMY } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import BeoForm from './BeoForm'
import BeoPrint from './BeoPrint'

type View = { name: 'list' } | { name: 'form'; id: string | null }

export default function Beo() {
  const { user } = useAuth()
  const [view, setView] = useState<View>({ name: 'list' })
  const [docs, setDocs] = useState<BeoDoc[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('all')
  const [printId, setPrintId] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data } = await supabase.from('beo_docs').select('*').order('event_date', { ascending: false })
    setDocs((data as BeoDoc[]) ?? [])
    setLoading(false)
  }, [])
  useEffect(() => {
    if (view.name === 'list') void load()
  }, [view.name, load])

  const filtered = useMemo(() => {
    const k = q.trim().toLowerCase()
    return docs.filter((d) => (status === 'all' || d.status === status) && (!k || [d.beo_no, d.account, d.post_as, d.venue, d.sales_owner].some((v) => (v ?? '').toLowerCase().includes(k))))
  }, [docs, q, status])

  if (!user) return null
  const editable = canEditBeo(user)

  /** Copy client, rooming list, signage and billing into a new BEO for the next day (menus cleared). */
  async function duplicate(src: BeoDoc) {
    setBusyId(src.id)
    try {
      const no = await supabase.rpc('next_beo_no')
      if (no.error || !no.data) throw no.error ?? new Error('สร้างเลข BEO ไม่สำเร็จ')
      const { id: _id, created_at: _c, updated_at: _u, ...rest } = src
      void _id; void _c; void _u
      const ins = await supabase
        .from('beo_docs')
        .insert({ ...rest, beo_no: no.data as string, event_date: addDays(src.event_date, 1), status: 'draft', data: duplicateData(normalizeBeoData(src.data)), created_by: user?.id ?? null })
        .select('id')
        .single()
      if (ins.error || !ins.data) throw ins.error ?? new Error('คัดลอกไม่สำเร็จ')
      toast.success(`สร้าง ${no.data} จากใบเดิมแล้ว — กรุณาแก้วันที่และเมนู`)
      setView({ name: 'form', id: ins.data.id as string })
    } catch (e) {
      toast.error('คัดลอกไม่สำเร็จ', { description: e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e) })
    }
    setBusyId(null)
  }

  if (view.name === 'form') {
    return <BeoForm editId={view.id} onCancel={() => setView({ name: 'list' })} onDone={() => setView({ name: 'list' })} />
  }

  return (
    <div>
      <PageHeader
        title="Banquet Event Order (BEO)"
        description="Sales & Marketing — ใบสั่งงานจัดเลี้ยงและประชุม"
        actions={editable && (
          <Button variant="accent" onClick={() => setView({ name: 'form', id: null })}><Plus /> สร้าง BEO ใหม่</Button>
        )}
      />
      <Card className="mb-4">
        <CardContent className="grid gap-3 sm:grid-cols-[1fr_14rem]">
          <Input placeholder="ค้นหา เลขที่ / บริษัท / Post As / Venue / Sales" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">ทุกสถานะ</SelectItem>
              {(Object.keys(BEO_STATUS) as BeoStatus[]).map((s) => <SelectItem key={s} value={s}>{BEO_STATUS[s].label}</SelectItem>)}
            </SelectContent>
          </Select>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  {['BEO No.', 'วันที่จัดงาน', 'Account', 'Post As', 'Venue', 'Booking Type', 'GTD Pax', 'Sales Owner', 'Status', ''].map((h) => <TableHead key={h} className="whitespace-nowrap">{h}</TableHead>)}
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="font-medium text-primary">{d.beo_no}</TableCell>
                    <TableCell className="whitespace-nowrap">{fmtDMY(d.event_date)}</TableCell>
                    <TableCell className="min-w-44">{d.account}</TableCell>
                    <TableCell className="min-w-40">{d.post_as}</TableCell>
                    <TableCell className="whitespace-nowrap">{d.venue}</TableCell>
                    <TableCell className="whitespace-nowrap">{d.booking_type}</TableCell>
                    <TableCell className="text-right tabular-nums">{d.gtd_pax}</TableCell>
                    <TableCell className="whitespace-nowrap">{d.sales_owner}</TableCell>
                    <TableCell><span className={cn('whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium', BEO_STATUS[d.status].badge)}>{BEO_STATUS[d.status].label}</span></TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1.5">
                        <Button variant="outline" size="sm" onClick={() => setPrintId(d.id)}><FileText /> PDF</Button>
                        {editable && (
                          <>
                            <Button variant="outline" size="sm" onClick={() => setView({ name: 'form', id: d.id })}><Pencil /> แก้ไข</Button>
                            <Button variant="outline" size="sm" disabled={busyId === d.id} onClick={() => duplicate(d)} title="คัดลอกสำหรับวันถัดไป"><Copy /> Duplicate (วันถัดไป)</Button>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {!loading && filtered.length === 0 && (
                  <TableRow><TableCell colSpan={10} className="py-10 text-center text-muted-foreground">ไม่พบ BEO</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
      {printId && <BeoPrint docId={printId} onClose={() => setPrintId(null)} />}
    </div>
  )
}
