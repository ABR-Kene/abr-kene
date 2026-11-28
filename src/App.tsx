import type { ReactElement } from 'react'
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'

import Layout from '@/components/Layout'
import { AuthProvider, useAuth } from '@/context/AuthContext'
import { getMenuForUser } from '@/data/menu'
import Login from '@/pages/Login'
import ResetPassword from '@/pages/ResetPassword'
import Placeholder from '@/pages/Placeholder'
import Attendance from '@/pages/hr/Attendance'
import EmployeeDashboard from '@/pages/hr/EmployeeDashboard'
import AnnualLeaveAdmin from '@/pages/hr/AnnualLeaveAdmin'
import AdminSettings from '@/pages/admin/AdminSettings'
import Users from '@/pages/admin/Users'
import Profile from '@/pages/hr/Profile'
import Leave from '@/pages/hr/Leave'
import Housekeeping from '@/pages/housekeeping/Housekeeping'
import DigitalLogbook from '@/pages/frontoffice/DigitalLogbook'
import WorkOrders from '@/pages/engineering/WorkOrders'
import Documents from '@/pages/communication/Documents'
import Beo from '@/pages/beo/Beo'
import BeoShare from '@/pages/beo/BeoShare'
import Transfers from '@/pages/transfers/Transfers'
import OrgChart from '@/pages/org/OrgChart'
import Sop from '@/pages/sop/Sop'
import SopPlayer from '@/pages/sop/SopPlayer'
import OtBank from '@/pages/otbank/OtBank'
import Notices from '@/pages/communication/Notices'

const PAGES: Record<string, ReactElement> = {
  dashboard: <EmployeeDashboard />,
  profile: <Profile />,
  admin: <AdminSettings />,
  users: <Users />,
  org: <OrgChart />,
  sop: <Sop />,
  otbank: <OtBank />,
  leave: <Leave />,
  approvals: <Leave defaultTab="approve" />,
  'hr-leave': <AnnualLeaveAdmin />,
  attendance: <Attendance />,
  engineering: <WorkOrders />,
  housekeeping: <Housekeeping />,
  frontoffice: <DigitalLogbook />,
  beo: <Beo />,
  transfers: <Transfers />,
  notice: <Notices />,
  documents: <Documents />,
}

function Protected() {
  const { user, ready, recovering } = useAuth()
  if (!ready) return <div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">กำลังโหลด…</div>
  // Arrived from a reset-password email: must choose a new password before anything else.
  if (recovering) return <Navigate to="/reset-password" replace />
  if (!user) return <Navigate to="/login" replace />
  return <Layout />
}

function AppRoutes() {
  const { user } = useAuth()
  const allowed = user ? getMenuForUser(user) : []

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/share/beo/:id" element={<BeoShare />} />
      <Route element={<Protected />}>
        {allowed.map((item) => (
          <Route key={item.key} path={item.path} element={PAGES[item.key] ?? <Placeholder />} />
        ))}
        <Route path="/sop/:id" element={<SopPlayer />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <HashRouter>
        <AppRoutes />
      </HashRouter>
      <Toaster position="top-center" richColors />
    </AuthProvider>
  )
}
