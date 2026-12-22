import PageHeader from '../../components/common/PageHeader';
import KarmicAssistPanel from '../../components/common/KarmicAssistPanel';
import { useAuth } from '../../contexts/AuthContext';
import { useAppData } from '../../contexts/AppDataContext';

export default function WorkerAssistPage() {
  const { user } = useAuth();
  const { advances, overtimeEntries } = useAppData();

  // The assistant only explains figures; the backend computes the worker's
  // current-month statement itself when a question is asked, so nothing
  // financial is read from (or trusted from) the browser.
  const outstandingAdvance = advances.filter((a) => a.workerId === user?.id).reduce((s, a) => s + a.outstandingBalance, 0);
  const overtimeHours = overtimeEntries.filter((o) => o.workerId === user?.id).reduce((s, o) => s + o.hours, 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Karmic Assist" description="Ask why your pay looks the way it does — grounded in your real numbers, explained in plain language." />
      <KarmicAssistPanel context={{ workerId: user?.id, workerName: user?.name.split(' ')[0] ?? 'there', outstandingAdvance, overtimeHours }} />
    </div>
  );
}
