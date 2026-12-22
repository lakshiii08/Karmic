import { useMemo, useState } from 'react';
import { CalendarCheck, CheckCircle2, ChevronLeft, ChevronRight, Clock, Info, Palmtree, XCircle } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import Tabs from '../../components/common/Tabs';
import Avatar from '../../components/common/Avatar';
import Badge from '../../components/common/Badge';
import Select from '../../components/forms/Select';
import { AttendancePill, SyncStatusPill } from '../../components/common/StatusPill';
import EmptyState from '../../components/common/EmptyState';
import { useAuth } from '../../contexts/AuthContext';
import { useAppData } from '../../contexts/AppDataContext';
import { countStatuses, statusByWorkerOn } from '../../utils/attendanceByDate';
import { addDaysToKey, formatDateKey, formatDayHeading, relativeDayName, todayKey } from '../../utils/dates';
import type { AttendanceEvent, AttendanceEventType, User } from '../../types';

const QUICK_ACTIONS: { type: AttendanceEventType; label: string; icon: typeof CheckCircle2; className: string }[] = [
  { type: 'check_in', label: 'Present', icon: CheckCircle2, className: 'hover:border-karmic-400 hover:bg-karmic-50' },
  { type: 'half_day', label: 'Half day', icon: Clock, className: 'hover:border-amber-400 hover:bg-amber-50' },
  { type: 'absent', label: 'Absent', icon: XCircle, className: 'hover:border-red-400 hover:bg-red-50' },
  { type: 'leave', label: 'Leave', icon: Palmtree, className: 'hover:border-blue-400 hover:bg-blue-50' },
];

const HISTORY_RANGES = [7, 14, 30] as const;

export default function AttendancePage() {
  const { user } = useAuth();
  const { sites, workers, attendanceEvents, recordAttendance } = useAppData();
  const [tab, setTab] = useState<'record' | 'history'>('record');
  const [selectedDate, setSelectedDate] = useState(todayKey());
  const [historyDays, setHistoryDays] = useState<number>(14);
  const [markingWorkerIds, setMarkingWorkerIds] = useState<Set<string>>(new Set());

  // Attendance belongs to a local calendar date. `today` is the viewer's date,
  // and the selected date can go back in time (to fill a missed day) but never
  // forward.
  const today = todayKey();
  const mySite = sites.find((s) => s.supervisorId === user?.id) ?? sites[0];
  const siteWorkers = useMemo(
    () => workers.filter((w) => w.role === 'worker' && w.siteId === mySite?.id && w.active),
    [workers, mySite?.id],
  );
  const siteEvents = useMemo(() => attendanceEvents.filter((a) => a.siteId === mySite?.id), [attendanceEvents, mySite?.id]);

  const statusOnSelected = useMemo(() => statusByWorkerOn(siteEvents, selectedDate), [siteEvents, selectedDate]);
  const selectedCounts = useMemo(
    () => countStatuses(siteWorkers.map((w) => statusOnSelected.get(w.id)).filter((s): s is AttendanceEvent => !!s)),
    [siteWorkers, statusOnSelected],
  );
  const notMarkedCount = siteWorkers.filter((w) => !statusOnSelected.has(w.id)).length;

  const goToDate = (date: string) => {
    if (date && date <= today) setSelectedDate(date);
  };

  const markAttendance = async (workerId: string, eventType: AttendanceEventType) => {
    if (!mySite || !user || markingWorkerIds.has(workerId)) return;
    setMarkingWorkerIds((prev) => new Set(prev).add(workerId));
    try {
      await recordAttendance({ workerId, siteId: mySite.id, recordedBy: user.id, eventType, workDate: selectedDate });
    } finally {
      setMarkingWorkerIds((prev) => {
        const next = new Set(prev);
        next.delete(workerId);
        return next;
      });
    }
  };

  const relativeSelected = relativeDayName(selectedDate, today);

  return (
    <div className="space-y-6">
      <PageHeader title="Attendance" description={`Record and review daily attendance for ${mySite?.name ?? 'your worksite'}, date by date.`} />

      <Tabs
        items={[
          { key: 'record', label: 'Record', count: notMarkedCount },
          { key: 'history', label: 'History by date' },
        ]}
        active={tab}
        onChange={(k) => setTab(k as typeof tab)}
      />

      {tab === 'record' ? (
        <>
          <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                aria-label="Previous day"
                icon={<ChevronLeft size={16} />}
                onClick={() => goToDate(addDaysToKey(selectedDate, -1))}
              />
              <input
                type="date"
                aria-label="Attendance date"
                className="input min-w-0 flex-1 sm:w-44 sm:flex-none"
                value={selectedDate}
                max={today}
                onChange={(e) => goToDate(e.target.value)}
              />
              <Button
                variant="secondary"
                size="sm"
                aria-label="Next day"
                icon={<ChevronRight size={16} />}
                disabled={selectedDate >= today}
                onClick={() => goToDate(addDaysToKey(selectedDate, 1))}
              />
              {selectedDate !== today && (
                <Button variant="ghost" size="sm" onClick={() => setSelectedDate(today)}>
                  Today
                </Button>
              )}
            </div>
            <div className="min-w-0 sm:text-right">
              <p className="text-sm font-semibold text-ink-900">
                {formatDateKey(selectedDate, { weekday: 'long' })}
              </p>
              {relativeSelected && <p className="text-xs text-ink-400">{relativeSelected}</p>}
            </div>
          </Card>

          <div className="flex flex-wrap gap-2" aria-label={`Summary for ${selectedDate}`}>
            <SummaryChip label="Present" value={selectedCounts.check_in} tone="success" />
            <SummaryChip label="Half day" value={selectedCounts.half_day} tone="warning" />
            <SummaryChip label="Absent" value={selectedCounts.absent} tone="danger" />
            <SummaryChip label="On leave" value={selectedCounts.leave} tone="info" />
            <SummaryChip label="Not marked" value={notMarkedCount} tone="neutral" />
          </div>

          {selectedDate !== today && (
            <div className="flex items-start gap-2 rounded-lg bg-blue-50 px-3 py-2.5 text-sm text-blue-800">
              <Info size={16} className="mt-0.5 shrink-0" />
              <span>You are recording for {formatDateKey(selectedDate)}. It is saved against that date, not today.</span>
            </div>
          )}

          <Card padded={false}>
            {siteWorkers.length === 0 ? (
              <EmptyState icon={<CalendarCheck size={24} />} title="No workers assigned here yet" />
            ) : (
              <ul className="divide-y divide-ink-100">
                {siteWorkers.map((w) => {
                  const existing = statusOnSelected.get(w.id);
                  const isMarking = markingWorkerIds.has(w.id);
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
                      ) : isMarking ? (
                        <p className="text-xs font-medium text-ink-400">Saving attendance…</p>
                      ) : (
                        <div className="flex gap-1.5 flex-wrap">
                          {QUICK_ACTIONS.map((action) => {
                            const Icon = action.icon;
                            return (
                              <button
                                key={action.type}
                                onClick={() => markAttendance(w.id, action.type)}
                                disabled={isMarking}
                                className={`flex items-center gap-1.5 rounded-lg border border-ink-200 px-2.5 py-1.5 text-xs font-medium text-ink-600 transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${action.className}`}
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
          {siteWorkers.length > 0 && (
            <p className="text-xs text-ink-400">
              A recorded status is permanent for its date. If one is wrong, an admin resolves it through the conflict workflow.
            </p>
          )}
        </>
      ) : (
        <HistoryByDate
          today={today}
          days={historyDays}
          onDaysChange={setHistoryDays}
          workers={siteWorkers}
          events={siteEvents}
          onRecordDate={(date) => {
            setSelectedDate(date);
            setTab('record');
          }}
        />
      )}
    </div>
  );
}

function SummaryChip({ label, value, tone }: { label: string; value: number; tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral' }) {
  return (
    <Badge tone={tone}>
      {label}: <span className="tabular-nums">{value}</span>
    </Badge>
  );
}

function HistoryByDate({
  today,
  days,
  onDaysChange,
  workers,
  events,
  onRecordDate,
}: {
  today: string;
  days: number;
  onDaysChange: (days: number) => void;
  workers: User[];
  events: AttendanceEvent[];
  onRecordDate: (date: string) => void;
}) {
  // Newest date first; every date in the range is listed, including dates with
  // no records, so a missed day is visible instead of silently absent.
  const dates = useMemo(() => Array.from({ length: days }, (_, i) => addDaysToKey(today, -i)), [today, days]);
  const byDate = useMemo(() => new Map(dates.map((date) => [date, statusByWorkerOn(events, date)])), [dates, events]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-ink-500">Each date shows who was marked and who is still missing.</p>
        <div className="w-40 shrink-0">
          <label htmlFor="attendance-range" className="sr-only">
            Date range
          </label>
          <Select id="attendance-range" value={days} onChange={(e) => onDaysChange(Number(e.target.value))}>
            {HISTORY_RANGES.map((range) => (
              <option key={range} value={range}>
                Last {range} days
              </option>
            ))}
          </Select>
        </div>
      </div>

      {workers.length === 0 ? (
        <Card>
          <EmptyState icon={<CalendarCheck size={24} />} title="No workers assigned here yet" />
        </Card>
      ) : (
        dates.map((date, index) => {
          const statuses = byDate.get(date) ?? new Map<string, AttendanceEvent>();
          const counts = countStatuses(workers.map((w) => statuses.get(w.id)).filter((s): s is AttendanceEvent => !!s));
          const marked = workers.filter((w) => statuses.has(w.id)).length;
          const missing = workers.length - marked;
          const relative = relativeDayName(date, today);
          return (
            <Card key={date} padded={false} className="overflow-hidden">
              <details className="group" open={index === 0 || (marked > 0 && index < 2)}>
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 px-4 py-3 hover:bg-ink-50/60 [&::-webkit-details-marker]:hidden">
                  <ChevronRight size={16} className="shrink-0 text-ink-400 transition-transform group-open:rotate-90" />
                  <div className="min-w-[10rem] flex-1">
                    <p className="text-sm font-semibold text-ink-900">
                      {formatDayHeading(date)}
                      {relative && <span className="ml-2 text-xs font-normal text-ink-400">{relative}</span>}
                    </p>
                    <p className="text-xs text-ink-500">
                      {marked === 0
                        ? 'No attendance recorded'
                        : `${counts.check_in} present · ${counts.half_day} half day · ${counts.absent} absent · ${counts.leave} leave`}
                      {marked > 0 && missing > 0 ? ` · ${missing} not marked` : ''}
                    </p>
                  </div>
                  {missing > 0 && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={(e) => {
                        e.preventDefault();
                        onRecordDate(date);
                      }}
                    >
                      {marked === 0 ? 'Record this day' : 'Mark the rest'}
                    </Button>
                  )}
                </summary>
                <ul className="divide-y divide-ink-50 border-t border-ink-100">
                  {workers.map((w) => {
                    const status = statuses.get(w.id);
                    return (
                      <li key={w.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Avatar name={w.name} size={26} color={w.avatarColor} />
                          <span className="truncate text-sm text-ink-700">{w.name}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {status ? (
                            <>
                              <AttendancePill eventType={status.eventType} />
                              {status.syncStatus !== 'synced' && <SyncStatusPill status={status.syncStatus} />}
                            </>
                          ) : (
                            <Badge tone="neutral">Not marked</Badge>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </details>
            </Card>
          );
        })
      )}
    </div>
  );
}
