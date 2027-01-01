import { Suspense, lazy } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import Loader from '../components/common/Loader'
import ProtectedRoute from '../components/common/ProtectedRoute'
import { useAuth } from '../context/AuthContext'
// Login is the first screen for signed-out visitors, so it ships in the main
// bundle (no extra request before the page can paint).
import Login from '../pages/auth/Login'
import Register from '../pages/auth/Register'

// Every other screen (and its translations, charts and camera code) is
// code-split and downloaded only when the user opens that page.
const AdminLayout = lazy(() => import('../components/admin/AdminLayout'))
const AdminDashboard = lazy(() => import('../pages/admin/Dashboard'))
const AdminUsers = lazy(() => import('../pages/admin/Users'))
const AdminScreenings = lazy(() => import('../pages/admin/Screenings'))
const AdminAIAssistant = lazy(() => import('../pages/admin/AIAssistant'))
const PatientLayout = lazy(() => import('../components/patient/PatientLayout'))
const PatientDashboard = lazy(() => import('../pages/patient/Dashboard'))
const PatientNewScreening = lazy(() => import('../pages/patient/NewScreening'))
const PatientScreeningResult = lazy(() => import('../pages/patient/ScreeningResult'))
const PatientReports = lazy(() => import('../pages/patient/Reports'))
const PatientProfile = lazy(() => import('../pages/patient/Profile'))
const PatientAIAssistant = lazy(() => import('../pages/patient/AIAssistant'))

function homeForRole(role) {
  return role === 'admin' ? '/admin' : '/patient'
}

function RoleHomeRedirect() {
  const { user, initializing } = useAuth()

  if (initializing) return <Loader fullPage label="Loading..." />
  return <Navigate to={user ? homeForRole(user.role) : '/login'} replace />
}

export default function AppRoutes() {
  return (
    <Suspense fallback={<Loader fullPage label="Loading..." />}>
      <Routes>
        <Route path="/" element={<RoleHomeRedirect />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />

        <Route element={<ProtectedRoute allowedRoles={['patient']} />}>
          <Route path="/patient" element={<PatientLayout />}>
            <Route index element={<PatientDashboard />} />
            <Route path="screening" element={<PatientNewScreening />} />
            <Route path="screening/:screeningId" element={<PatientScreeningResult />} />
            <Route path="reports" element={<PatientReports />} />
            <Route path="assistant" element={<PatientAIAssistant />} />
            <Route path="profile" element={<PatientProfile />} />
          </Route>
        </Route>

        <Route element={<ProtectedRoute allowedRoles={['admin']} />}>
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminDashboard />} />
            <Route path="users" element={<AdminUsers />} />
            <Route path="screenings" element={<AdminScreenings />} />
            <Route path="assistant" element={<AdminAIAssistant />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}
