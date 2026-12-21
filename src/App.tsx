import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { AppLayout } from '@/layouts/AppLayout';
import { LoginPage } from '@/pages/LoginPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { AcademicsPage } from '@/pages/AcademicsPage';
import { AttendancePage } from '@/pages/AttendancePage';
import { ExamsPage } from '@/pages/ExamsPage';
import { FeesPage } from '@/pages/FeesPage';
import { HomeworkPage } from '@/pages/HomeworkPage';
import { LeaveApplicationsPage } from '@/pages/LeaveApplicationsPage';
import { NoticesPage } from '@/pages/NoticesPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { StudentsPage } from '@/pages/StudentsPage';
import { StaffPage } from '@/pages/StaffPage';
import { TimetablesPage } from '@/pages/TimetablesPage';

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to="/login" replace />} />
        <Route path="/login" element={<LoginPage />} />

        <Route
          path="/app"
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="dashboard" element={<Navigate to="/app" replace />} />
          <Route
            path="students"
            element={
              <ProtectedRoute allowedRoles={['super_admin', 'school_admin', 'teacher']}>
                <StudentsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="staff"
            element={
              <ProtectedRoute allowedRoles={['super_admin', 'school_admin']}>
                <StaffPage />
              </ProtectedRoute>
            }
          />
          <Route path="academics" element={<AcademicsPage />} />
          <Route path="attendance" element={<AttendancePage />} />
          <Route path="homework" element={<HomeworkPage />} />
          <Route path="exams" element={<ExamsPage />} />
          <Route
            path="fees"
            element={
              <ProtectedRoute allowedRoles={['super_admin', 'school_admin', 'student']}>
                <FeesPage />
              </ProtectedRoute>
            }
          />
          <Route path="timetables" element={<TimetablesPage />} />
          <Route path="announcements" element={<NoticesPage />} />
          <Route path="leaves" element={<LeaveApplicationsPage />} />
          <Route path="calendar" element={<Navigate to="/app/timetables" replace />} />
          <Route path="settings" element={<SettingsPage initialTab="profile" />} />
          <Route
            path="activity-logs"
            element={
              <ProtectedRoute allowedRoles={['super_admin', 'school_admin']}>
                <SettingsPage initialTab="logs" />
              </ProtectedRoute>
            }
          />
        </Route>

        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
