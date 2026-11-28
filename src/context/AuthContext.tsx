import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'

import { supabase } from '@/lib/supabase'
import type { Department, RoleLevel, User } from '@/types'

interface AuthState {
  user: User | null
  /** false until the stored Supabase session (if any) has been checked. */
  ready: boolean
  /** true while the user arrived from a password-reset email and must set a new password. */
  recovering: boolean
  setRecovering: (v: boolean) => void
  /** Why a signed-in Supabase account was refused (e.g. no matching employee profile). */
  authError: string
  logout: () => void
  updateUser: (patch: Partial<User>) => void
}

const STORAGE_KEY = 'hotel-hr-mock-user'
const COLS = 'id, full_name, role_level, department, position, avatar_thumb_path, email, is_active'

const AuthContext = createContext<AuthState | null>(null)

/** Older builds stored a demo (mock) user in localStorage: remove it so it can never be used. */
function clearLegacyDemoUser() {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
}

interface ProfileRow {
  id: string
  full_name: string
  role_level: number
  department: string
  position: string | null
  avatar_thumb_path: string | null
  email: string | null
  is_active: boolean
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)
  const [recovering, setRecovering] = useState(false)
  const [authError, setAuthError] = useState('')

  useEffect(() => {
    clearLegacyDemoUser()
    let alive = true

    /** Find the employee profile for a Supabase session (by auth id, else link by email on first login). */
    async function applySession(session: Session | null) {
      if (!session) return
      const email = (session.user.email ?? '').toLowerCase()
      let row: ProfileRow | null = ((await supabase.from('profiles').select(COLS).eq('auth_user_id', session.user.id).maybeSingle()).data as ProfileRow | null) ?? null
      if (!row && email) {
        row = ((await supabase.from('profiles').select(COLS).eq('email', email).maybeSingle()).data as ProfileRow | null) ?? null
        if (row) await supabase.from('profiles').update({ auth_user_id: session.user.id }).eq('id', row.id)
      }
      if (!alive) return
      if (!row) {
        setAuthError(`บัญชี ${email} ยังไม่ได้ลงทะเบียนเป็นพนักงานในระบบ กรุณาติดต่อ HR / Admin`)
        await supabase.auth.signOut()
        return
      }
      if (!row.is_active) {
        setAuthError('บัญชีนี้ถูกปิดใช้งาน กรุณาติดต่อ HR / Admin')
        await supabase.auth.signOut()
        return
      }
      setAuthError('')
      setUser({
        id: row.id,
        name: row.full_name,
        role: row.role_level as RoleLevel,
        department: row.department as Department,
        position: row.position,
        avatarThumb: row.avatar_thumb_path,
        email: row.email ?? email,
        authed: true,
      })
    }

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setRecovering(true)
      if (event === 'SIGNED_OUT') {
        setUser((cur) => (cur?.authed ? null : cur))
        setRecovering(false)
        return
      }
      // Run outside the callback: calling supabase inside it can deadlock the auth client.
      setTimeout(() => {
        void applySession(session).finally(() => {
          if (alive && event === 'INITIAL_SESSION') setReady(true)
        })
      }, 0)
    })
    return () => {
      alive = false
      data.subscription.unsubscribe()
    }
  }, [])

  const updateUser = useCallback((patch: Partial<User>) => {
    setUser((cur) => (cur ? { ...cur, ...patch } : cur))
  }, [])

  const logout = useCallback(() => {
    void supabase.auth.signOut()
    setUser(null)
  }, [])

  const value = useMemo(
    () => ({ user, ready, recovering, setRecovering, authError, logout, updateUser }),
    [user, ready, recovering, authError, logout, updateUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
