import { useCallback, useEffect, useState } from 'react'
import { Plus } from 'lucide-react'

import PageHeader from '@/components/PageHeader'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import { STATUS_META } from '@/data/engineering'
import { signedUrls } from '@/lib/images'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import type { FileAsset, WorkOrder, WorkOrderStatus } from '@/types/db'

import NewWorkOrderForm from './NewWorkOrderForm'
import WorkOrderCard from './WorkOrderCard'

type Filter = 'all' | WorkOrderStatus

export default function WorkOrders() {
  const { user } = useAuth()
  const [orders, setOrders] = useState<WorkOrder[]>([])
  const [assets, setAssets] = useState<FileAsset[]>([])
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const [filter, setFilter] = useState<Filter>('all')
  const [showForm, setShowForm] = useState(false)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!user) return
    let q = supabase
      .from('work_orders')
      .select('*, requester:profiles!requester_id(full_name, department), assignee:profiles!assignee_id(full_name, department)')
      .order('created_at', { ascending: false })
      .limit(100)
    // Non-engineering staff (supervisor level and below) only see their own tickets.
    if (user.department !== 'Engineer' && user.role >= 4) q = q.eq('requester_id', user.id)
    const { data } = await q
    const list = (data as WorkOrder[]) ?? []
    setOrders(list)

    if (list.length) {
      const { data: files } = await supabase
        .from('file_assets')
        .select('*')
        .eq('ref_table', 'work_orders')
        .in('ref_id', list.map((o) => o.id))
      const fa = (files as FileAsset[]) ?? []
      setAssets(fa)
      setThumbs(await signedUrls(fa.map((f) => f.thumbnail_path).filter((p): p is string => !!p)))
    } else {
      setAssets([])
    }
    setLoading(false)
  }, [user])

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load()
  }, [load])

  const count = (s: WorkOrderStatus) => orders.filter((o) => o.status === s).length
  const visible = filter === 'all' ? orders : orders.filter((o) => o.status === filter)

  const tabs: { key: Filter; label: string; n: number }[] = [
    { key: 'all', label: 'ทั้งหมด', n: orders.length },
    ...(Object.keys(STATUS_META) as WorkOrderStatus[]).map((s) => ({ key: s, label: STATUS_META[s].label, n: count(s) })),
  ]

  return (
    <div>
      <PageHeader
        title="แจ้งซ่อม (Work Order)"
        description="แจ้งปัญหาและติดตามสถานะงานซ่อมบำรุง"
        actions={
          !showForm && (
            <Button variant="accent" onClick={() => setShowForm(true)}>
              <Plus /> แจ้งซ่อมใหม่
            </Button>
          )
        }
      />

      {showForm && (
        <NewWorkOrderForm
          onCancel={() => setShowForm(false)}
          onCreated={() => {
            setShowForm(false)
            load()
          }}
        />
      )}

      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setFilter(t.key)}
            className={cn(
              'shrink-0 rounded-full border px-4 py-1.5 text-sm transition-colors',
              filter === t.key ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:bg-muted',
            )}
          >
            {t.label} <span className="ml-1 opacity-70">{t.n}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        {visible.map((o) => (
          <WorkOrderCard
            key={o.id}
            order={o}
            photos={assets.filter((a) => a.ref_id === o.id)}
            thumbUrls={thumbs}
            onChanged={load}
          />
        ))}
      </div>

      {!loading && visible.length === 0 && (
        <div className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">
          ยังไม่มีรายการแจ้งซ่อม กด "แจ้งซ่อมใหม่" เพื่อเริ่มต้น
        </div>
      )}
    </div>
  )
}
