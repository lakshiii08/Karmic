import { useMemo, useState } from 'react';
import { CalendarCheck, CheckCircle2, XCircle, Clock, Palmtree } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card, { CardHeader } from '../../components/common/Card';
import Button from '../../components/common/Button';
import Tabs from '../../components/common/Tabs';
import Avatar from '../../components/common/Avatar';
import { AttendancePill, SyncStatusPill } from '../../components/common/StatusPill';
import EmptyState from '../../components/common/EmptyState';
import { useAuth } from '../../contexts/AuthContext';
import { useAppData } from '../../contexts/AppDataContext';
import { formatDateTime, isoDateDaysAgo } from '../../utils/formatters';
import type { AttendanceEventType } from '../../types';

const QUICK_ACTIONS: { type: AttendanceEventType; label: string; icon: typeof CheckCircle2; className: string }[] = [
  { type: 'check_in', label: 'Present', icon: CheckCircle2, className: 'hover:border-karmic-400 hover:bg-karmic-50' },
  { type: 'half_day', label: 'Half day', icon: Clock, className: 'hover:border-amber-400 hover:bg-amber-50' },
  { type: 'absent', label: 'Absent', icon: XCircle, className: 'hover:border-red-400 hover:bg-red-50' },
  { type: 'leave', label: 'Leave', icon: Palmtree, className: 'hover:border-blue-400 hover:bg-blue-50' },
];

export default function AttendancePage() {
  const { user } = useAuth();
  const { sites, workers, attendanceEvents, recordAttendance } = useAppData();
  const [tab, setTab] = useState<'record' | 'history'>('record');

  const mySite = sites.find((s) => s.supervisorId === user?.id) ?? sites[0];
  const siteWorkers = workers.filter((w) => w.siteId === mySite?.id && w.active);

  const todayIso = isoDateDaysAgo(0).slice(0, 10);
  const todaysEvents = attendanceEvents.filter((a) => a.siteId === mySite?.id && a.deviceTimestamp.slice(0, 10) === todayIso);
  const markedWorkerIds = new Set(todaysEvents.map((a) => a.workerId));

  const history = useMemo(
    () =>
      [...attendanceEvents]
        .filter((a) => a.siteId === mySite?.id)
        .sort((a, b) => (a.deviceTimestamp < b.deviceTimestamp ? 1 : -1))
        .slice(0, 40),
    [attendanceEvents, mySite],
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Attendance" description={`Record and review daily attendance for ${mySite?.name ?? 'your worksite'}.`} />

      <Tabs
        items={[
          { key: 'record', label: 'Record today', count: siteWorkers.length - markedWorkerIds.size },
          { key: 'history', label: 'History' },
        ]}
        active={tab}
        onChange={(k) => setTab(k as typeof tab)}
      />

      {tab === 'record' ? (
        <Card padded={false}>
          {siteWorkers.length === 0 ? (
            <EmptyState icon={<CalendarCheck size={24} />} title="No workers assigned here yet" />
          ) : (
            <ul className="divide-y divide-ink-100">
              {siteWorkers.map((w) => {
                const existing = todaysEvents.find((a) => a.workerId === w.id);
                return (
                  <li key={w.id} className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3.5">
                    <div className="flex items-center gap-3 flex-1 min-w-0">
                      <Avatar name={w.name} color={w.avatarColor} size={34} />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink-800 truncate">{w.name}</p>
                        <p className="text-xs text-ink-400">{w.phone}</p>
                      </div>
                    </div>
                    {existing ? (
                      <div className="flex items-center gap-2">
                        <AttendancePill eventType={existing.eventType} />
                        <SyncStatusPill status={existing.syncStatus} />
                      </div>
                    ) : (
                      <div className="flex gap-1.5 flex-wrap">
                        {QUICK_ACTIONS.map((action) => {
                          const Icon = action.icon;
                          return (
                            <button
                              key={action.type}
                              onClick={() =>
                                recordAttendance({
                                  workerId: w.id,
                                  siteId: mySite!.id,
                                  recordedBy: user!.id,
                                  eventType: action.type,
                                })
                              }
                              className={`flex items-center gap-1.5 rounded-lg border border-ink-200 px-2.5 py-1.5 text-xs font-medium text-ink-600 transition-colors ${action.className}`}
                            >
                              <Icon size={13} />
                              {action.label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      ) : (
        <Card padded={false}>
          <CardHeader title="Attendance history" subtitle="Most recent entries first" />
          <div className="overflow-x-auto px-1 pb-2">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-ink-400 border-b border-ink-100">
                  <th className="px-3 py-2.5">Worker</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Sync</th>
                  <th className="px-3 py-2.5">Recorded</th>
                </tr>
              </thead>
              <tbody>
                {history.map((a) => {
                  const worker = workers.find((w) => w.id === a.workerId);
                  if (!worker) return null;
                  return (
                    <tr key={a.id} className="border-b border-ink-50 last:border-0">
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={worker.name} size={26} color={worker.avatarColor} />
                          <span className="text-ink-700">{worker.name}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <AttendancePill eventType={a.eventType} />
                      </td>
                      <td className="px-3 py-2.5">
                        <SyncStatusPill status={a.syncStatus} />
                      </td>
                      <td className="px-3 py-2.5 text-ink-500">{formatDateTime(a.deviceTimestamp)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
