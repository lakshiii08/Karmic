import PageHeader from '../../components/common/PageHeader';
import KarmicAssistPanel from '../../components/common/KarmicAssistPanel';
import { useAuth } from '../../contexts/AuthContext';
import { useAppData } from '../../contexts/AppDataContext';

export default function WorkerAssistPage() {
  const { user } = useAuth();
  const { wageStatements, advances, overtimeEntries } = useAppData();

  const statement = wageStatements.filter((s) => s.workerId === user?.id).sort((a, b) => (a.periodStart < b.periodStart ? 1 : -1))[0];
  const outstandingAdvance = advances.filter((a) => a.workerId === user?.id).reduce((s, a) => s + a.outstandingBalance, 0);
  const overtimeHours = overtimeEntries.filter((o) => o.workerId === user?.id).reduce((s, o) => s + o.hours, 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Karmic Assist" description="Ask why your pay looks the way it does — grounded in your real numbers, explained in plain language." />
      <KarmicAssistPanel context={{ workerName: user?.name.split(' ')[0] ?? 'there', statement, outstandingAdvance, overtimeHours }} />
    </div>
  );
}
