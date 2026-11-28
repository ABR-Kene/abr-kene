import { useMemo, useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { Building2, Ellipsis, LogOut, X } from 'lucide-react'

import Avatar from '@/components/Avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import { GROUP_LABELS, MENU, getMenuForUser } from '@/data/menu'
import type { MenuItem } from '@/data/menu'
import { cn } from '@/lib/utils'
import { ROLES } from '@/types'

const MOBILE_PRIMARY_COUNT = 4

/** A parent path (e.g. /admin) must not stay highlighted while its child (/admin/users) is open. */
const hasChildPath = (path: string) => MENU.some((o) => o.path.startsWith(`${path}/`))

export default function Layout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [moreOpen, setMoreOpen] = useState(false)

  const menu = useMemo(() => (user ? getMenuForUser(user) : []), [user])
  if (!user) return null

  const role = ROLES.find((r) => r.level === user.role)
  const needsMore = menu.length > MOBILE_PRIMARY_COUNT + 1
  const primary = needsMore ? menu.slice(0, MOBILE_PRIMARY_COUNT) : menu
  const overflow = needsMore ? menu.slice(MOBILE_PRIMARY_COUNT) : []

  const groups = (Object.keys(GROUP_LABELS) as MenuItem['group'][])
    .map((g) => ({ g, items: menu.filter((m) => m.group === g) }))
    .filter((x) => x.items.length > 0)

  function handleLogout() {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="min-h-screen lg:flex">
      {/* ---------- Desktop sidebar ---------- */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col bg-primary text-primary-foreground lg:flex">
        <div className="flex items-center gap-3 px-5 py-5">
          <span className="flex size-10 items-center justify-center rounded-lg bg-accent text-accent-foreground">
            <Building2 className="size-5" />
          </span>
          <div className="leading-tight">
            <p className="font-heading text-sm font-semibold">ABR.Kene</p>
            <p className="text-xs text-secondary">Back of House</p>
          </div>
        </div>

        <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-4">
          {groups.map(({ g, items }) => (
            <div key={g}>
              <p className="px-3 pb-1 text-[11px] font-medium tracking-wider text-secondary/70 uppercase">
                {GROUP_LABELS[g]}
              </p>
              <ul className="space-y-0.5">
                {items.map((item) => (
                  <li key={item.key}>
                    <NavLink
                      to={item.path}
                      end={hasChildPath(item.path)}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors',
                          isActive
                            ? 'bg-accent font-medium text-accent-foreground'
                            : 'text-primary-foreground/85 hover:bg-white/10',
                        )
                      }
                    >
                      <item.icon className="size-4.5 shrink-0" />
                      {item.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/10 p-4">
          <div className="flex items-center gap-3">
            <NavLink to="/profile" className="flex min-w-0 flex-1 items-center gap-3" title="โปรไฟล์ของฉัน">
              <Avatar name={user.name} path={user.avatarThumb} />
              <div className="min-w-0 flex-1 leading-tight">
                <p className="truncate text-sm font-medium">{user.name}</p>
                <p className="truncate text-xs text-secondary">
                  {role?.label} · {user.department}
                </p>
              </div>
            </NavLink>
            <Button
              variant="ghost"
              size="icon"
              className="size-8 text-primary-foreground hover:bg-white/10 hover:text-primary-foreground"
              onClick={handleLogout}
              aria-label="ออกจากระบบ"
            >
              <LogOut />
            </Button>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* ---------- Mobile top bar ---------- */}
        <header className="sticky top-0 z-30 flex items-center justify-between bg-primary px-4 py-3 text-primary-foreground lg:hidden">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-md bg-accent text-accent-foreground">
              <Building2 className="size-4" />
            </span>
            <span className="font-heading text-sm font-semibold">ABR.Kene</span>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="accent">{role?.label}</Badge>
            <Button
              variant="ghost"
              size="icon"
              className="size-8 text-primary-foreground hover:bg-white/10 hover:text-primary-foreground"
              onClick={handleLogout}
              aria-label="ออกจากระบบ"
            >
              <LogOut />
            </Button>
          </div>
        </header>

        <main className="flex-1 px-4 py-5 pb-24 lg:px-8 lg:py-8 lg:pb-8">
          <Outlet />
        </main>
      </div>

      {/* ---------- Mobile bottom navigation ---------- */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t bg-card pb-[env(safe-area-inset-bottom)] lg:hidden">
        <ul className="flex">
          {primary.map((item) => (
            <li key={item.key} className="flex-1">
              <NavLink
                to={item.path}
                end={hasChildPath(item.path)}
                onClick={() => setMoreOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex flex-col items-center gap-0.5 px-1 py-2 text-[11px]',
                    isActive ? 'font-medium text-primary' : 'text-muted-foreground',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={cn(
                        'flex h-6 w-10 items-center justify-center rounded-full transition-colors',
                        isActive && 'bg-accent/30',
                      )}
                    >
                      <item.icon className="size-5" />
                    </span>
                    <span className="max-w-full truncate">{item.label.split(' ')[0]}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
          {needsMore && (
            <li className="flex-1">
              <button
                type="button"
                onClick={() => setMoreOpen(true)}
                className="flex w-full flex-col items-center gap-0.5 px-1 py-2 text-[11px] text-muted-foreground"
              >
                <span className="flex h-6 w-10 items-center justify-center">
                  <Ellipsis className="size-5" />
                </span>
                เมนูอื่นๆ
              </button>
            </li>
          )}
        </ul>
      </nav>

      {/* ---------- Mobile "more" sheet ---------- */}
      {moreOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <button
            type="button"
            className="absolute inset-0 bg-black/40"
            onClick={() => setMoreOpen(false)}
            aria-label="ปิด"
          />
          <div className="absolute inset-x-0 bottom-0 rounded-t-2xl bg-card p-4 pb-8 shadow-xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base">เมนูทั้งหมด</h3>
              <Button variant="ghost" size="icon" className="size-8" onClick={() => setMoreOpen(false)}>
                <X />
              </Button>
            </div>
            <ul className="grid grid-cols-3 gap-2">
              {overflow.map((item) => (
                <li key={item.key}>
                  <NavLink
                    to={item.path}
                    end={hasChildPath(item.path)}
                    onClick={() => setMoreOpen(false)}
                    className={({ isActive }) =>
                      cn(
                        'flex h-full flex-col items-center gap-1.5 rounded-xl border p-3 text-center text-xs',
                        isActive
                          ? 'border-accent bg-accent/15 font-medium text-primary'
                          : 'text-foreground',
                      )
                    }
                  >
                    <item.icon className="size-5 text-primary" />
                    {item.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  )
}
