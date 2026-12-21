import { CalendarCheck, Wallet, HandCoins, CheckCircle2 } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import StatCard from '../../components/common/StatCard';
import Card, { CardHeader } from '../../components/common/Card';
import Button from '../../components/common/Button';
import { AttendancePill } from '../../components/common/StatusPill';
import OfflineBanner from '../../components/common/OfflineBanner';
import { useAuth } from '../../contexts/AuthContext';
import { useAppData } from '../../contexts/AppDataContext';
import { formatCurrency, formatDateTime, isoDateDaysAgo } from '../../utils/formatters';

export default function WorkerHome() {
  const { user } = useAuth();
  const { attendanceEvents, advances, wageStatements, acknowledgeAttendance } = useAppData();

  const myAttendance = attendanceEvents.filter((a) => a.workerId === user?.id).sort((a, b) => (a.deviceTimestamp < b.deviceTimestamp ? 1 : -1));
  const todayIso = isoDateDaysAgo(0).slice(0, 10);
  const todayEntry = myAttendance.find((a) => a.deviceTimestamp.slice(0, 10) === todayIso);

  const myAdvances = advances.filter((a) => a.workerId === user?.id);
  const outstanding = myAdvances.reduce((s, a) => s + a.outstandingBalance, 0);

  const myStatements = wageStatements.filter((s) => s.workerId === user?.id).sort((a, b) => (a.periodStart < b.periodStart ? 1 : -1));
  const latest = myStatements[0];

  const unacknowledged = myAttendance.filter((a) => !a.acknowledged).slice(0, 5);

  return (
    <div className="space-y-6">
      <PageHeader title={`Hi, ${user?.name.split(' ')[0]}`} description="Here's your attendance and earnings at a glance." />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="flex items-center gap-4">
          <div className="rounded-lg bg-karmic-50 text-karmic-700 p-3">
            <CalendarCheck size={20} />
          </div>
          <div>
            <p className="text-xs text-ink-500">Today</p>
            {todayEntry ? <AttendancePill eventType={todayEntry.eventType} /> : <p className="text-sm text-ink-400">Not marked yet</p>}
          </div>
        </Card>
        <StatCard label="Net pay (latest period)" value={formatCurrency(latest?.net ?? 0)} icon={<Wallet size={18} />} tone="wage" />
        <StatCard label="Outstanding advance" value={formatCurrency(outstanding)} icon={<HandCoins size={18} />} tone={outstanding > 0 ? 'danger' : 'karmic'} />
      </div>

      <OfflineBanner />

      <Card>
        <CardHeader title="Entries awaiting your acknowledgement" subtitle="Acknowledging creates its own event — it never edits the original entry" />
        {unacknowledged.length === 0 ? (
          <p className="text-sm text-ink-400 py-6 text-center">You're all caught up — nothing pending.</p>
        ) : (
          <ul className="space-y-3">
            {unacknowledged.map((a) => (
              <li key={a.id} className="flex items-center gap-3 flex-wrap">
                <AttendancePill eventType={a.eventType} />
                <span className="text-sm text-ink-600 flex-1">{formatDateTime(a.deviceTimestamp)}</span>
                <Button size="sm" variant="secondary" icon={<CheckCircle2 size={14} />} onClick={() => acknowledgeAttendance(a.id)}>
                  Acknowledge
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
