import DashboardLayout from './DashboardLayout';
import { workerNav } from '../routes/navConfig';

export default function WorkerLayout() {
  return <DashboardLayout items={workerNav} roleLabel="Worker Portal" />;
}
