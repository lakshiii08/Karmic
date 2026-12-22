import { useMemo } from 'react';
import { TrendingUp, Users, Wallet } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card, { CardHeader } from '../../components/common/Card';
import StatCard from '../../components/common/StatCard';
import TrendAreaChart from '../../components/charts/TrendAreaChart';
import ComparisonBarChart from '../../components/charts/ComparisonBarChart';
import DistributionPieChart from '../../components/charts/DistributionPieChart';
import { useAppData } from '../../contexts/AppDataContext';
import { formatCurrency, formatDate, isoDateDaysAgo } from '../../utils/formatters';
import { isStatusEvent } from '../../utils/attendanceByDate';
import { dateKeyOfTimestamp } from '../../utils/dates';

export default function Analytics() {
  const { workers, sites, attendanceEvents, payments, advances, pieceRateEntries, overtimeEntries } = useAppData();

  const attendanceBySite = useMemo(
    () =>
      sites.map((site) => {
        const siteWorkerIds = new Set(workers.filter((w) => w.siteId === site.id).map((w) => w.id));
        const events = attendanceEvents.filter((a) => isStatusEvent(a) && siteWorkerIds.has(a.workerId));
        const present = events.filter((a) => a.eventType === 'check_in' || a.eventType === 'half_day').length;
        const rate = events.length ? Math.round((present / events.length) * 100) : 0;
        return { label: site.name.split(' ')[0], value: rate };
      }),
    [sites, workers, attendanceEvents],
  );

  const attendanceTrend = useMemo(() => {
    const days = Array.from({ length: 14 }, (_, i) => 13 - i);
    return days.map((d) => {
      const dateIso = isoDateDaysAgo(d);
      const dayEvents = attendanceEvents.filter((a) => isStatusEvent(a) && dateKeyOfTimestamp(a.deviceTimestamp) === dateIso);
      const present = dayEvents.filter((a) => a.eventType === 'check_in' || a.eventType === 'half_day').length;
      const rate = dayEvents.length ? Math.round((present / dayEvents.length) * 100) : 0;
      return { label: formatDate(isoDateDaysAgo(d), { month: 'short' }), value: rate };
    });
  }, [attendanceEvents]);

  const wageDistribution = useMemo(() => {
    const gross = payments.reduce((s, p) => s + p.amount, 0) * 0.72;
    const overtime = overtimeEntries.reduce((s, o) => s + o.hours * 85 * 1.5, 0);
    const pieceRate = pieceRateEntries.reduce((s, p) => s + p.quantity * p.rateSnapshot, 0);
    return [
      { label: 'Daily wages', value: Math.round(gross), color: '#1c7052' },
      { label: 'Overtime', value: Math.round(overtime), color: '#f98307' },
      { label: 'Piece-rate', value: Math.round(pieceRate), color: '#2563a8' },
    ];
  }, [payments, overtimeEntries, pieceRateEntries]);

  const topEarners = useMemo(
    () =>
      [...workers]
        .map((w) => ({ worker: w, total: payments.filter((p) => p.workerId === w.id).reduce((s, p) => s + p.amount, 0) }))
        .sort((a, b) => b.total - a.total)
        .slice(0, 6)
        .map((e) => ({ label: e.worker.name.split(' ')[0], value: e.total })),
    [workers, payments],
  );

  const avgAttendance = attendanceBySite.length
    ? Math.round(attendanceBySite.reduce((s, d) => s + d.value, 0) / attendanceBySite.length)
    : 0;
  const totalWages = payments.reduce((s, p) => s + p.amount, 0);
  const avgWagePerWorker = workers.length ? Math.round(totalWages / workers.length) : 0;

  return (
    <div className="space-y-6">
      <PageHeader title="Analytics" description="Attendance and wage analytics computed from the same deterministic records used everywhere else in KARMIC." />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Average attendance rate" value={`${avgAttendance}%`} icon={<TrendingUp size={18} />} />
        <StatCard label="Average wage per worker" value={formatCurrency(avgWagePerWorker)} icon={<Wallet size={18} />} tone="wage" />
        <StatCard label="Workers tracked" value={String(workers.length)} icon={<Users size={18} />} tone="info" subtext={`${advances.length} advances on record`} />
      </div>

      <Card>
        <CardHeader title="Attendance rate trend" subtitle="Last 14 days, all worksites combined" />
        <TrendAreaChart data={attendanceTrend} valueFormatter={(v) => `${v}%`} />
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <CardHeader title="Attendance rate by worksite" />
          <ComparisonBarChart data={attendanceBySite} color="#1c7052" valueFormatter={(v) => `${v}%`} />
        </Card>
        <Card>
          <CardHeader title="Wage composition" subtitle="Illustrative split of recorded wage spend" />
          <DistributionPieChart data={wageDistribution} valueFormatter={(v) => formatCurrency(v)} />
        </Card>
      </div>

      <Card>
        <CardHeader title="Top earners" subtitle="By total recorded payments" />
        <ComparisonBarChart data={topEarners} color="#f98307" valueFormatter={(v) => formatCurrency(v)} />
      </Card>
    </div>
  );
}
