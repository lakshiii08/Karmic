import { useMemo } from 'react';
import { Users, Building2, CalendarCheck, Wallet, HandCoins, ShieldAlert } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import StatCard from '../../components/common/StatCard';
import Card, { CardHeader } from '../../components/common/Card';
import Badge from '../../components/common/Badge';
import Avatar from '../../components/common/Avatar';
import TrendAreaChart from '../../components/charts/TrendAreaChart';
import ComparisonBarChart from '../../components/charts/ComparisonBarChart';
import { useAppData } from '../../contexts/AppDataContext';
import { formatCurrency, formatDate, isoDateDaysAgo } from '../../utils/formatters';
import { AttendancePill } from '../../components/common/StatusPill';
import { isStatusEvent } from '../../utils/attendanceByDate';
import { dateKeyOfTimestamp } from '../../utils/dates';

export default function AdminOverview() {
  const { workers, sites, attendanceEvents, payments, advances, ledgerEntries, conflicts, disputes } = useAppData();

  const activeWorkers = workers.filter((w) => w.role === 'worker' && w.active);
  const activeSites = sites.filter((s) => s.status === 'active');

  // Local calendar date; only recorded statuses count (an acknowledgement is a receipt, not attendance).
  const todayIso = isoDateDaysAgo(0);
  const todaysAttendance = attendanceEvents.filter((a) => isStatusEvent(a) && dateKeyOfTimestamp(a.deviceTimestamp) === todayIso);
  const presentToday = todaysAttendance.filter((a) => a.eventType === 'check_in' || a.eventType === 'half_day').length;
  const attendanceRate = todaysAttendance.length
    ? Math.round((presentToday / todaysAttendance.length) * 100)
    : 0;

  const totalWagesPaid = payments.reduce((sum, p) => sum + p.amount, 0);
  const outstandingAdvances = advances.reduce((sum, a) => sum + a.outstandingBalance, 0);

  const openConflicts = conflicts.filter((c) => c.status === 'open').length;
  const openDisputes = disputes.filter((d) => d.status !== 'resolved').length;

  const attendanceTrend = useMemo(() => {
    const days = Array.from({ length: 14 }, (_, i) => 13 - i);
    return days.map((d) => {
      const dateIso = isoDateDaysAgo(d);
      const dayEvents = attendanceEvents.filter((a) => isStatusEvent(a) && dateKeyOfTimestamp(a.deviceTimestamp) === dateIso);
      const present = dayEvents.filter((a) => a.eventType === 'check_in' || a.eventType === 'half_day').length;
      const rate = dayEvents.length ? Math.round((present / dayEvents.length) * 100) : 0;
      return { label: formatDate(isoDateDaysAgo(d), { month: 'short', day: '2-digit', year: undefined }), value: rate };
    });
  }, [attendanceEvents]);

  const wagesBySite = useMemo(
    () =>
      sites.map((site) => {
        const siteWorkerIds = new Set(workers.filter((w) => w.role === 'worker' && w.siteId === site.id).map((w) => w.id));
        const total = payments.filter((p) => siteWorkerIds.has(p.workerId)).reduce((s, p) => s + p.amount, 0);
        return { label: site.name.split(' ')[0], value: Math.round(total) };
      }),
    [sites, workers, payments],
  );

  // The API returns ledger rows newest-first. Keep the newest six instead of
  // slicing from the tail, which previously displayed the oldest seed rows.
  const recentLedger = [...ledgerEntries].sort((a, b) => b.seq - a.seq).slice(0, 6);
  const recentAttendance = [...todaysAttendance]
    .sort((a, b) => (a.deviceTimestamp < b.deviceTimestamp ? 1 : -1))
    .slice(0, 6);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admin Overview"
        description="A system-wide view of workers, attendance, wages and trust across all worksites."
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total workers" value={String(activeWorkers.length)} icon={<Users size={18} />} subtext={`${workers.length - activeWorkers.length} deactivated`} />
        <StatCard label="Active worksites" value={String(activeSites.length)} icon={<Building2 size={18} />} tone="info" subtext={`${sites.length} total`} />
        <StatCard label="Today's attendance" value={`${attendanceRate}%`} icon={<CalendarCheck size={18} />} tone="wage" subtext={`${presentToday}/${todaysAttendance.length || workers.length} marked present`} />
        <StatCard label="Total wages paid" value={formatCurrency(totalWagesPaid)} icon={<Wallet size={18} />} subtext="Across all recorded payments" />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Outstanding advances" value={formatCurrency(outstandingAdvances)} icon={<HandCoins size={18} />} tone="danger" subtext={`${advances.length} advances issued`} />
        <StatCard label="Open conflicts" value={String(openConflicts)} icon={<ShieldAlert size={18} />} tone="info" subtext="Awaiting admin resolution" />
        <StatCard label="Open disputes" value={String(openDisputes)} icon={<ShieldAlert size={18} />} tone="danger" subtext="Raised by workers" />
        <StatCard label="Ledger entries" value={String(ledgerEntries.length)} icon={<ShieldAlert size={18} />} subtext="Append-only, chained by hash" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Attendance rate — last 14 days" subtitle="Share of workers marked present or half-day" />
          <TrendAreaChart data={attendanceTrend} valueFormatter={(v) => `${v}%`} />
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Wages paid by site" subtitle="Recorded payments" />
          <ComparisonBarChart data={wagesBySite} valueFormatter={(v) => formatCurrency(v)} />
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader title="Today's attendance activity" subtitle="Most recent check-ins across all sites" />
          {recentAttendance.length === 0 ? (
            <p className="text-sm text-ink-400 py-6 text-center">No attendance recorded yet today.</p>
          ) : (
            <ul className="space-y-3">
              {recentAttendance.map((a) => {
                const worker = workers.find((w) => w.id === a.workerId);
                if (!worker) return null;
                return (
                  <li key={a.id} className="flex items-center gap-3">
                    <Avatar name={worker.name} color={worker.avatarColor} size={32} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-ink-800 truncate">{worker.name}</p>
                      <p className="text-xs text-ink-400">{sites.find((s) => s.id === worker.siteId)?.name}</p>
                    </div>
                    <AttendancePill eventType={a.eventType} />
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Recent TrustLedger activity" subtitle="Latest append-only entries" />
          <ul className="space-y-3">
            {recentLedger.map((entry) => (
              <li key={entry.id} className="flex items-start gap-3">
                <Badge tone={entry.tampered ? 'danger' : 'neutral'}>#{entry.seq}</Badge>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-ink-700 truncate">{entry.eventType.replace(/_/g, ' ')}</p>
                  <p className="text-xs text-ink-400 truncate">{entry.payloadSummary}</p>
                </div>
                <span className="text-xs text-ink-400 shrink-0">{formatDate(entry.createdAt)}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
