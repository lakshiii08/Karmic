import { useEffect, useMemo, useState } from 'react';
import PageHeader from '../../components/common/PageHeader';
import KarmicAssistPanel from '../../components/common/KarmicAssistPanel';
import Select from '../../components/forms/Select';
import { useAppData } from '../../contexts/AppDataContext';
import { useAuth } from '../../contexts/AuthContext';

export default function SupervisorAssistPage() {
  const { user } = useAuth();
  const { workers } = useAppData();
  const siteWorkers = useMemo(
    () => workers.filter((worker) => worker.role === 'worker' && worker.active && worker.siteId === user?.siteId),
    [workers, user?.siteId],
  );
  const [workerId, setWorkerId] = useState('');

  useEffect(() => {
    if (!workerId && siteWorkers[0]) setWorkerId(siteWorkers[0].id);
  }, [workerId, siteWorkers]);

  const selectedWorker = siteWorkers.find((worker) => worker.id === workerId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Karmic Assist"
        description="Choose a worker to receive an explanation based on server-authorized attendance and wage figures."
        action={
          <Select value={workerId} onChange={(event) => setWorkerId(event.target.value)} className="w-64">
            <option value="">Select a worker</option>
            {siteWorkers.map((worker) => (
              <option key={worker.id} value={worker.id}>{worker.name}</option>
            ))}
          </Select>
        }
      />
      <KarmicAssistPanel
        context={{
          workerId: selectedWorker?.id,
          workerName: selectedWorker?.name ?? 'a worker',
        }}
      />
    </div>
  );
}
