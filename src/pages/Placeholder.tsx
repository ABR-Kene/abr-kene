import { useLocation } from 'react-router-dom'
import { Construction } from 'lucide-react'

import { Card, CardContent } from '@/components/ui/card'
import { useAuth } from '@/context/AuthContext'
import { MENU } from '@/data/menu'
import { ROLES } from '@/types'

/** Temporary page for modules built in Steps 3-5. */
export default function Placeholder() {
  const { pathname } = useLocation()
  const { user } = useAuth()
  const item = MENU.find((m) => m.path === pathname)
  const role = ROLES.find((r) => r.level === user?.role)

  return (
    <div className="space-y-4">
      <h1 className="text-2xl">{item?.label ?? 'หน้า'}</h1>
      <Card>
        <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
          <Construction className="size-10 text-accent" />
          <p className="font-heading text-lg text-primary">กำลังพัฒนาใน Step ถัดไป</p>
          <p className="text-sm text-muted-foreground">
            ผู้ใช้: {user?.name} · {role?.label} · {user?.department}
          </p>
        </CardContent>
      </Card>
    </div>
  )
}
