import { useMemo, useState } from 'react';
import { History } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card from '../../components/common/Card';
import Tabs from '../../components/common/Tabs';
import Badge from '../../components/common/Badge';
import { AttendancePill, SyncStatusPill } from '../../components/common/StatusPill';
import EmptyState from '../../components/common/EmptyState';
import Pagination from '../../components/common/Pagination';
import { usePagination } from '../../hooks/usePagination';
import { useAuth } from '../../contexts/AuthContext';
import { useAppData } from '../../contexts/AppDataContext';
import { groupAttendanceByDate } from '../../utils/attendanceByDate';
import { formatDateKey, relativeDayName, todayKey } from '../../utils/dates';
import { formatCurrency, formatDate } from '../../utils/formatters';

export default function HistoryPage() {
  const { user } = useAuth();
  const { attendanceEvents, pieceRateEntries, overtimeEntries } = useAppData();
  const [tab, setTab] = useState<'attendance' | 'work'>('attendance');
  const today = todayKey();

  // One row per calendar date (newest first), not one row per raw event: the
  // status recorded for that date plus whether the worker acknowledged it.
  const myDays = useMemo(
    () => groupAttendanceByDate(attendanceEvents.filter((a) => a.workerId === user?.id)),
    [attendanceEvents, user?.id],
  );
  const myWork = [
    ...pieceRateEntries.filter((p) => p.workerId === user?.id).map((p) => ({ id: p.id, date: p.workDate, detail: `${p.quantity} units × ${formatCurrency(p.rateSnapshot)} — ${p.taskType.replace('_', ' ')}`, verified: !!p.verifiedBy })),
    ...overtimeEntries.filter((o) => o.workerId === user?.id).map((o) => ({ id: o.id, date: o.workDate, detail: `${o.hours} hrs overtime`, verified: !!o.approvedBy })),
  ].sort((a, b) => (a.date < b.date ? 1 : -1));

  const attendancePage = usePagination(myDays, 10);
  const workPage = usePagination(myWork, 10);

  return (
    <div className="space-y-6">
      <PageHeader title="History" description="Your attendance, date by date, and your logged work." />

      <Tabs
        items={[
          { key: 'attendance', label: 'Attendance by date', count: myDays.length },
          { key: 'work', label: 'Work history', count: myWork.length },
        ]}
        active={tab}
        onChange={(k) => setTab(k as typeof tab)}
      />

      <Card padded={false}>
        {tab === 'attendance' ? (
          myDays.length === 0 ? (
            <EmptyState icon={<History size={22} />} title="No attendance recorded yet" description="Days appear here as your supervisor marks them." />
          ) : (
            <>
              <ul className="divide-y divide-ink-100">
                {attendancePage.pageItems.map((day) => {
                  const relative = relativeDayName(day.date, today);
                  return (
                    <li key={`${day.workerId}-${day.date}`} className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-ink-800">{formatDateKey(day.date, { weekday: 'short' })}</p>
                        {relative && <p className="text-xs text-ink-400">{relative}</p>}
                      </div>
                      <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                        {day.acknowledged && <Badge tone="neutral">Acknowledged</Badge>}
                        {day.status ? (
                          <>
                            <AttendancePill eventType={day.status.eventType} />
                            {day.status.syncStatus !== 'synced' && <SyncStatusPill status={day.status.syncStatus} />}
                          </>
                        ) : (
                          <Badge tone="neutral">No status</Badge>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
              <div className="px-4 sm:px-5 pb-4">
                <Pagination
                  page={attendancePage.page}
                  pageCount={attendancePage.pageCount}
                  totalItems={attendancePage.totalItems}
                  pageSize={attendancePage.pageSize}
                  onPageChange={attendancePage.setPage}
                />
              </div>
            </>
          )
        ) : myWork.length === 0 ? (
          <EmptyState icon={<History size={22} />} title="No work logged yet" />
        ) : (
          <>
            <ul className="divide-y divide-ink-100">
              {workPage.pageItems.map((w) => (
                <li key={w.id} className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5">
                  <div className="min-w-0">
                    <p className="text-sm text-ink-700">{w.detail}</p>
                    <p className="text-xs text-ink-400">{formatDate(w.date)}</p>
                  </div>
                  <Badge tone={w.verified ? 'success' : 'warning'}>{w.verified ? 'Verified' : 'Awaiting verification'}</Badge>
                </li>
              ))}
            </ul>
            <div className="px-4 sm:px-5 pb-4">
              <Pagination
                page={workPage.page}
                pageCount={workPage.pageCount}
                totalItems={workPage.totalItems}
                pageSize={workPage.pageSize}
                onPageChange={workPage.setPage}
              />
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
