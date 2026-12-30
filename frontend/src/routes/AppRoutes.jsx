import { Navigate, Route, Routes } from 'react-router-dom'
import Loader from '../components/common/Loader'
import ProtectedRoute from '../components/common/ProtectedRoute'
import { useAuth } from '../context/AuthContext'
import Login from '../pages/auth/Login'
import Register from '../pages/auth/Register'
import AdminLayout from '../components/admin/AdminLayout'
import AdminDashboard from '../pages/admin/Dashboard'
import AdminUsers from '../pages/admin/Users'
import AdminScreenings from '../pages/admin/Screenings'
import AdminAIAssistant from '../pages/admin/AIAssistant'
import PatientLayout from '../components/patient/PatientLayout'
import PatientDashboard from '../pages/patient/Dashboard'
import PatientNewScreening from '../pages/patient/NewScreening'
import PatientScreeningResult from '../pages/patient/ScreeningResult'
import PatientReports from '../pages/patient/Reports'
import PatientProfile from '../pages/patient/Profile'
import PatientAIAssistant from '../pages/patient/AIAssistant'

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
  )
}
