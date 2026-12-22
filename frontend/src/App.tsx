import { Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './routes/ProtectedRoute';

import LoginPage from './pages/auth/LoginPage';

import AdminLayout from './layouts/AdminLayout';
import AdminOverview from './pages/admin/AdminOverview';
import WorkerManagement from './pages/admin/WorkerManagement';
import WorksiteManagement from './pages/admin/WorksiteManagement';
import WagePolicyManagement from './pages/admin/WagePolicyManagement';
import PaymentRecords from './pages/admin/PaymentRecords';
import AdvancesDeductions from './pages/admin/AdvancesDeductions';
import LedgerExplorer from './pages/admin/LedgerExplorer';
import ConflictQueue from './pages/admin/ConflictQueue';
import Analytics from './pages/admin/Analytics';

import SupervisorLayout from './layouts/SupervisorLayout';
import SupervisorOverview from './pages/supervisor/SupervisorOverview';
import WorkerDirectory from './pages/supervisor/WorkerDirectory';
import AttendancePage from './pages/supervisor/AttendancePage';
import WorkLogPage from './pages/supervisor/WorkLogPage';
import SyncStatusPage from './pages/supervisor/SyncStatusPage';
import SupervisorAssistPage from './pages/supervisor/AssistPage';

import WorkerLayout from './layouts/WorkerLayout';
import WorkerHome from './pages/worker/WorkerHome';
import HistoryPage from './pages/worker/HistoryPage';
import EarningsPage from './pages/worker/EarningsPage';
import PaymentsPage from './pages/worker/PaymentsPage';
import WorkerAssistPage from './pages/worker/AssistPage';

import SettingsPage from './pages/settings/SettingsPage';

import NotFound from './pages/NotFound';

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/login" replace />} />
      <Route path="/login" element={<LoginPage />} />

      <Route element={<ProtectedRoute role="admin" />}>
        <Route element={<AdminLayout />}>
          <Route path="/admin" element={<AdminOverview />} />
          <Route path="/admin/workers" element={<WorkerManagement />} />
          <Route path="/admin/worksites" element={<WorksiteManagement />} />
          <Route path="/admin/wage-policies" element={<WagePolicyManagement />} />
          <Route path="/admin/payments" element={<PaymentRecords />} />
          <Route path="/admin/advances" element={<AdvancesDeductions />} />
          <Route path="/admin/ledger" element={<LedgerExplorer />} />
          <Route path="/admin/conflicts" element={<ConflictQueue />} />
          <Route path="/admin/analytics" element={<Analytics />} />
          <Route path="/admin/settings" element={<SettingsPage />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute role="supervisor" />}>
        <Route element={<SupervisorLayout />}>
          <Route path="/supervisor" element={<SupervisorOverview />} />
          <Route path="/supervisor/workers" element={<WorkerDirectory />} />
          <Route path="/supervisor/attendance" element={<AttendancePage />} />
          <Route path="/supervisor/work-log" element={<WorkLogPage />} />
          <Route path="/supervisor/sync" element={<SyncStatusPage />} />
          <Route path="/supervisor/assist" element={<SupervisorAssistPage />} />
          <Route path="/supervisor/settings" element={<SettingsPage />} />
        </Route>
      </Route>

      <Route element={<ProtectedRoute role="worker" />}>
        <Route element={<WorkerLayout />}>
          <Route path="/worker" element={<WorkerHome />} />
          <Route path="/worker/history" element={<HistoryPage />} />
          <Route path="/worker/earnings" element={<EarningsPage />} />
          <Route path="/worker/payments" element={<PaymentsPage />} />
          <Route path="/worker/assist" element={<WorkerAssistPage />} />
          <Route path="/worker/settings" element={<SettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
