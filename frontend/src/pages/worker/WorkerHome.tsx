import { useMemo } from 'react';
import { CalendarCheck, Wallet, HandCoins, CheckCircle2 } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import StatCard from '../../components/common/StatCard';
import Card, { CardHeader } from '../../components/common/Card';
import Button from '../../components/common/Button';
import { AttendancePill } from '../../components/common/StatusPill';
import { useAuth } from '../../contexts/AuthContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useWageStatement } from '../../hooks/useWageStatement';
import { dateKeyOfTimestamp, formatDayHeading, recentMonthPeriods, relativeDayName, todayKey } from '../../utils/dates';
import { formatCurrency } from '../../utils/formatters';

export default function WorkerHome() {
  const { user } = useAuth();
  const { attendanceEvents, advances, acknowledgeAttendance } = useAppData();

  // "Today" is the viewer's local calendar date. An acknowledgement ('ack') is
  // a receipt for a status, never a status itself, so it must not count here.
  const today = todayKey();
  const myStatusEvents = attendanceEvents
    .filter((a) => a.workerId === user?.id && a.eventType !== 'ack')
    .sort((a, b) => (a.deviceTimestamp < b.deviceTimestamp ? 1 : -1));
  const todayEntry = myStatusEvents.find((a) => dateKeyOfTimestamp(a.deviceTimestamp) === today);
  const unacknowledged = myStatusEvents.filter((a) => !a.acknowledged).slice(0, 5);

  const myAdvances = advances.filter((a) => a.workerId === user?.id);
  const outstanding = myAdvances.reduce((s, a) => s + a.outstandingBalance, 0);

  // Net pay for the current month so far (month start through today), from the
  // backend wage engine: attendance, overtime, advances and deductions included.
  const month = useMemo(() => recentMonthPeriods(1, today)[0], [today]);
  const { statement, isLoading, error } = useWageStatement(user?.id, month.start, month.end);
  const netValue = statement ? formatCurrency(statement.net) : isLoading ? 'Loading…' : error ? 'Unavailable' : '—';

  return (
    <div className="space-y-6">
      <PageHeader title={`Hi, ${user?.name.split(' ')[0]}`} description="Here's your attendance and earnings at a glance." />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <Card className="col-span-2 flex min-w-0 items-center gap-4 lg:col-span-1">
          <div className="shrink-0 rounded-lg bg-karmic-50 text-karmic-700 p-3">
            <CalendarCheck size={20} />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-ink-500">Today · {formatDayHeading(today)}</p>
            <div className="mt-1">
              {todayEntry ? <AttendancePill eventType={todayEntry.eventType} /> : <p className="text-sm text-ink-400">Not marked yet</p>}
            </div>
          </div>
        </Card>
        <StatCard
          label="Net pay (this month)"
          value={netValue}
          icon={<Wallet size={18} />}
          tone="wage"
          subtext={error && !statement ? error : 'Month to date, after deductions'}
        />
        <StatCard
          label="Outstanding advance"
          value={formatCurrency(outstanding)}
          icon={<HandCoins size={18} />}
          tone={outstanding > 0 ? 'danger' : 'karmic'}
        />
      </div>

      <Card>
        <CardHeader title="Entries awaiting your acknowledgement" subtitle="Acknowledging creates its own event — it never edits the original entry" />
        {unacknowledged.length === 0 ? (
          <p className="text-sm text-ink-400 py-6 text-center">You're all caught up — nothing pending.</p>
        ) : (
          <ul className="space-y-3">
            {unacknowledged.map((a) => {
              const day = dateKeyOfTimestamp(a.deviceTimestamp);
              const relative = relativeDayName(day, today);
              return (
                // The status and date stay together on one line; when the
                // button does not fit beside them (very narrow phones) it drops
                // to its own line instead of overlapping the date.
                <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <div className="flex items-center gap-3">
                    <AttendancePill eventType={a.eventType} />
                    <span>
                      <span className="block whitespace-nowrap text-sm text-ink-700">{formatDayHeading(day)}</span>
                      {relative && <span className="block text-xs text-ink-400">{relative}</span>}
                    </span>
                  </div>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="ml-auto"
                    icon={<CheckCircle2 size={14} />}
                    onClick={() => acknowledgeAttendance(a.id)}
                  >
                    Acknowledge
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
