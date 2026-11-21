import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Eye, EyeOff, MessageCircle, Save } from 'lucide-react'

import PageHeader from '@/components/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/context/AuthContext'
import { fmtDateTime } from '@/lib/format'
import { supabase } from '@/lib/supabase'
import { isValidLineGroupId, useLineGroups } from '@/lib/useLineGroups'

const HINTS: Record<string, string> = {
  engineer: 'แจ้งซ่อม / Work Order ใหม่',
  housekeeping: 'สถานะห้องพัก แจ้งเข้ากลุ่มแม่บ้านและฟรอนต์',
  all_staff: 'ประกาศ E-Notice ถึงพนักงานทุกแผนก',
}

export default function AdminSettings() {
  const { user } = useAuth()
  const { groups, reload } = useLineGroups()
  const [values, setValues] = useState<Record<number, string>>({})
  const [reveal, setReveal] = useState<Record<number, boolean>>({})
  const [saving, setSaving] = useState<number | null>(null)

  useEffect(() => {
    setValues((v) => {
      const next = { ...v }
      for (const g of groups) if (next[g.slot] === undefined) next[g.slot] = g.group_id ?? ''
      return next
    })
  }, [groups])

  if (!user) return null
  if (user.role !== 1) {
    return <p className="py-10 text-center text-muted-foreground">เฉพาะ Admin / Dev เท่านั้นที่เข้าหน้านี้ได้</p>
  }

  async function save(slot: number) {
    if (!user) return
    const v = (values[slot] ?? '').trim()
    if (v && !isValidLineGroupId(v)) {
      toast.warning('รูปแบบ GroupID ไม่ตรงมาตรฐาน LINE', { description: 'ปกติขึ้นต้นด้วย C ตามด้วยตัวอักษร/ตัวเลข 32 ตัว บันทึกให้แล้ว กรุณาตรวจอีกครั้ง' })
    }
    setSaving(slot)
    const { error } = await supabase
      .from('line_groups')
      .update({ group_id: v || null, updated_by: user.id, updated_at: new Date().toISOString() })
      .eq('slot', slot)
    setSaving(null)
    if (error) return void toast.error('บันทึกไม่สำเร็จ', { description: error.message })
    toast.success('บันทึก LINE GroupID แล้ว')
    void reload()
  }

  return (
    <div>
      <PageHeader title="ตั้งค่าระบบ" description="สำหรับ Admin / Dev" />
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <MessageCircle className="size-4 text-[#06C755]" /> LINE Group ID
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {groups.map((g) => {
            const dirty = (values[g.slot] ?? '') !== (g.group_id ?? '')
            const show = !!reveal[g.slot]
            return (
              <div key={g.slot} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[11rem_1fr_auto] sm:items-center">
                <div>
                  <p className="font-medium">
                    LineGroupID {g.slot} = {g.label}
                  </p>
                  <p className="text-xs text-muted-foreground">{HINTS[g.key]}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    type={show ? 'text' : 'password'}
                    value={values[g.slot] ?? ''}
                    onChange={(e) => setValues((v) => ({ ...v, [g.slot]: e.target.value }))}
                    placeholder="Cxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                    autoComplete="off"
                    spellCheck={false}
                    aria-label={`LINE Group ID ${g.label}`}
                  />
                  <Button type="button" variant="ghost" size="icon" onClick={() => setReveal((r) => ({ ...r, [g.slot]: !show }))} aria-label={show ? 'ซ่อน' : 'แสดง'}>
                    {show ? <EyeOff /> : <Eye />}
                  </Button>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={g.group_id ? 'success' : 'outline'}>{g.group_id ? 'ตั้งค่าแล้ว' : 'ยังไม่ตั้งค่า'}</Badge>
                  <Button size="sm" disabled={!dirty || saving === g.slot} onClick={() => save(g.slot)}>
                    <Save /> บันทึก
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground sm:col-span-3">แก้ไขล่าสุด {fmtDateTime(g.updated_at)}</p>
              </div>
            )
          })}
          <p className="text-xs text-muted-foreground">
            ค่าเก็บในฐานข้อมูลตาราง line_groups และใช้ระบุกลุ่มปลายทางเมื่อยิง Webhook ผ่าน n8n (ตอนนี้ยังเป็นการจำลอง) ปัจจุบันฐานข้อมูลยังเปิดกว้างชั่วคราว
            ต้องทำ RLS ให้เฉพาะ Admin อ่าน/แก้ได้พร้อมระบบล็อกอินจริง
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
