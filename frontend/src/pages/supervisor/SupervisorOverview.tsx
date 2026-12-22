import { useMemo, useState } from 'react';
import { CalendarCheck, Users, PackageCheck, Clock3 } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import StatCard from '../../components/common/StatCard';
import Card, { CardHeader } from '../../components/common/Card';
import Select from '../../components/forms/Select';
import Avatar from '../../components/common/Avatar';
import { AttendancePill } from '../../components/common/StatusPill';
import { useAuth } from '../../contexts/AuthContext';
import { useAppData } from '../../contexts/AppDataContext';
import { isoDateDaysAgo } from '../../utils/formatters';
import { isStatusEvent } from '../../utils/attendanceByDate';
import { dateKeyOfTimestamp } from '../../utils/dates';

export default function SupervisorOverview() {
  const { user } = useAuth();
  const { sites, workers, attendanceEvents, outbox } = useAppData();
  const mySites = sites.filter((s) => s.supervisorId === user?.id);
  const [siteId, setSiteId] = useState(mySites[0]?.id ?? sites[0]?.id ?? '');

  const siteWorkers = workers.filter((w) => w.role === 'worker' && w.siteId === siteId);
  // Local calendar date; acknowledgements are receipts, not attendance, so they are excluded.
  const todayIso = isoDateDaysAgo(0);
  const todaysEvents = attendanceEvents.filter((a) => a.siteId === siteId && isStatusEvent(a) && dateKeyOfTimestamp(a.deviceTimestamp) === todayIso);
  const present = todaysEvents.filter((a) => a.eventType === 'check_in' || a.eventType === 'half_day').length;
  const pendingCount = outbox.filter((o) => o.status === 'pending').length;

  const recent = useMemo(
    () => [...todaysEvents].sort((a, b) => (a.deviceTimestamp < b.deviceTimestamp ? 1 : -1)).slice(0, 8),
    [todaysEvents],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome, ${user?.name.split(' ')[0]}`}
        description="Here's what's happening at your worksite today."
        action={
          mySites.length > 1 ? (
            <Select value={siteId} onChange={(e) => setSiteId(e.target.value)} className="w-56">
              {mySites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          ) : undefined
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Workers at site" value={String(siteWorkers.length)} icon={<Users size={18} />} />
        <StatCard label="Present today" value={`${present}/${siteWorkers.length}`} icon={<CalendarCheck size={18} />} tone="wage" />
        <StatCard label="Pending offline entries" value={String(pendingCount)} icon={<Clock3 size={18} />} tone="info" />
        <StatCard label="Worksite" value={sites.find((s) => s.id === siteId)?.name ?? '—'} icon={<PackageCheck size={18} />} />
      </div>

      <Card>
        <CardHeader title="Today's attendance activity" subtitle="Most recent entries at your worksite" />
        {recent.length === 0 ? (
          <p className="text-sm text-ink-400 py-8 text-center">No attendance recorded yet today. Head to Attendance to get started.</p>
        ) : (
          <ul className="space-y-3">
            {recent.map((a) => {
              const worker = workers.find((w) => w.id === a.workerId);
              if (!worker) return null;
              return (
                <li key={a.id} className="flex items-center gap-3">
                  <Avatar name={worker.name} color={worker.avatarColor} size={32} />
                  <span className="text-sm font-medium text-ink-800 flex-1 truncate">{worker.name}</span>
                  <AttendancePill eventType={a.eventType} />
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
