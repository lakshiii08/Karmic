import DashboardLayout from './DashboardLayout';
import { adminNav } from '../routes/navConfig';

export default function AdminLayout() {
  return <DashboardLayout items={adminNav} roleLabel="Admin Portal" />;
}
