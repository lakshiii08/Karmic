import DashboardLayout from './DashboardLayout';
import { supervisorNav } from '../routes/navConfig';

export default function SupervisorLayout() {
  return <DashboardLayout items={supervisorNav} roleLabel="Supervisor Dashboard" />;
}
