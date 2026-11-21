import { useCallback, useEffect, useMemo, useState } from 'react'
import { FileText, Plus } from 'lucide-react'

import PageHeader from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { STATUS_META, TYPE_META } from '@/data/transfers'
import { fmtDMY, fmtMoney } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { DEPARTMENTS } from '@/types'
import type { TransferDoc, TransferStatus, TransferType } from '@/types/db'
import TransferDetail from './TransferDetail'
import TransferForm from './TransferForm'
import TransferPrint from './TransferPrint'

type View = { name: 'list' } | { name: 'form'; id: string | null } | { name: 'detail'; id: string }
const ALL = 'all'

export default function Transfers() {
  const [view, setView] = useState<View>({ name: 'list' })
  const [docs, setDocs] = useState<TransferDoc[]>([])
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState<string>(ALL)
  const [type, setType] = useState<string>(ALL)
  const [dept, setDept] = useState<string>(ALL)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [printId, setPrintId] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data } = await supabase.from('transfer_docs').select('*').order('doc_date', { ascending: false }).order('doc_no', { ascending: false })
    setDocs((data as TransferDoc[]) ?? [])
    setLoading(false)
  }, [])

  useEffect(() => {
    if (view.name === 'list') void load()
  }, [view.name, load])

  const filtered = useMemo(
    () =>
      docs.filter(
        (d) =>
          (status === ALL || d.status === status) &&
          (type === ALL || d.doc_type === type) &&
          (dept === ALL || d.from_dept === dept || d.to_dept === dept) &&
          (!from || d.doc_date >= from) &&
          (!to || d.doc_date <= to),
      ),
    [docs, status, type, dept, from, to],
  )

  if (view.name === 'form') {
    return <TransferForm editId={view.id} onCancel={() => setView(view.id ? { name: 'detail', id: view.id } : { name: 'list' })} onDone={(id) => setView({ name: 'detail', id })} />
  }
  if (view.name === 'detail') {
    return <TransferDetail docId={view.id} onBack={() => setView({ name: 'list' })} onEdit={() => setView({ name: 'form', id: view.id })} />
  }

  return (
    <div>
      <PageHeader
        title="Internal Transfer & Spoil Report"
        description="ใบโอนสินค้าภายในและรายงานของเสีย — อนุมัติ 4 ขั้นตอน"
        actions={
          <Button variant="accent" onClick={() => setView({ name: 'form', id: null })}>
            <Plus /> สร้างเอกสารใหม่
          </Button>
        }
      />

      <Card className="mb-4">
        <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1.5">
            <Label>สถานะ</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>ทั้งหมด</SelectItem>
                {(Object.keys(STATUS_META) as TransferStatus[]).map((s) => (
                  <SelectItem key={s} value={s}>{STATUS_META[s].label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>ประเภท</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>ทั้งหมด</SelectItem>
                {(Object.keys(TYPE_META) as TransferType[]).map((t) => (
                  <SelectItem key={t} value={t}>{TYPE_META[t].label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>แผนก (ต้นทาง/ปลายทาง)</Label>
            <Select value={dept} onValueChange={setDept}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>ทั้งหมด</SelectItem>
                {DEPARTMENTS.map((d) => (
                  <SelectItem key={d} value={d}>{d}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-from">ตั้งแต่วันที่</Label>
            <Input id="f-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="f-to">ถึงวันที่</Label>
            <Input id="f-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>เลขที่เอกสาร</TableHead>
                  <TableHead>วันที่</TableHead>
                  <TableHead>ประเภท</TableHead>
                  <TableHead>From → To</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead>สถานะ</TableHead>
                  <TableHead className="text-right">PDF</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((d) => (
                  <TableRow key={d.id} className="cursor-pointer" onClick={() => setView({ name: 'detail', id: d.id })}>
                    <TableCell className="font-medium text-primary">{d.doc_no}</TableCell>
                    <TableCell>{fmtDMY(d.doc_date)}</TableCell>
                    <TableCell>
                      <span className={cn('rounded-md border px-2 py-0.5 text-xs font-medium', TYPE_META[d.doc_type].badge)}>{TYPE_META[d.doc_type].label}</span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{d.from_dept} → {d.to_dept}</TableCell>
                    <TableCell className="text-right tabular-nums">{Number(d.total) > 0 ? fmtMoney(Number(d.total)) : '—'}</TableCell>
                    <TableCell>
                      <span className={cn('whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium', STATUS_META[d.status].badge)}>{STATUS_META[d.status].label}</span>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={(e) => {
                          e.stopPropagation()
                          setPrintId(d.id)
                        }}
                      >
                        <FileText /> ดู PDF
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
                {!loading && filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={7} className="py-10 text-center text-muted-foreground">ไม่พบเอกสาร</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
      {printId && <TransferPrint docId={printId} onClose={() => setPrintId(null)} />}
    </div>
  )
}
