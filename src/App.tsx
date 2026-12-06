import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { DashboardLayout } from './layouts/DashboardLayout';
import { AiOperationsPage } from './pages/AiOperationsPage';
import { AnomaliesPage } from './pages/AnomaliesPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { IncidentHistoryPage } from './pages/IncidentHistoryPage';
import { IncidentsPage } from './pages/IncidentsPage';
import { InfrastructurePage } from './pages/InfrastructurePage';
import { LoginPage } from './pages/LoginPage';
import { OverviewPage } from './pages/OverviewPage';
import { ProfilePage } from './pages/ProfilePage';
import { RcaPage } from './pages/RcaPage';
import { RecoveryCenterPage } from './pages/RecoveryCenterPage';
import { RegisterPage } from './pages/RegisterPage';
import { ReportsPage } from './pages/ReportsPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { ServicesPage } from './pages/ServicesPage';
import { SettingsPage } from './pages/SettingsPage';

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public Authentication Routes */}
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />

            {/* Protected Dashboard Routes */}
            <Route element={<ProtectedRoute />}>
              <Route element={<DashboardLayout />}>
                <Route path="/" element={<OverviewPage />} />
                <Route path="/infrastructure" element={<InfrastructurePage />} />
                <Route path="/services" element={<ServicesPage />} />
                <Route path="/anomalies" element={<AnomaliesPage />} />
                <Route path="/incidents" element={<IncidentsPage />} />
                <Route path="/rca" element={<RcaPage />} />
                <Route path="/ai-ops" element={<AiOperationsPage />} />
                <Route path="/recovery" element={<RecoveryCenterPage />} />
                <Route path="/history" element={<IncidentHistoryPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="/profile" element={<ProfilePage />} />
              </Route>
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
