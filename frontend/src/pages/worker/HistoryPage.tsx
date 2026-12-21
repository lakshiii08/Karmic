import { useState } from 'react';
import { History } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card from '../../components/common/Card';
import Tabs from '../../components/common/Tabs';
import Badge from '../../components/common/Badge';
import { AttendancePill } from '../../components/common/StatusPill';
import EmptyState from '../../components/common/EmptyState';
import Pagination from '../../components/common/Pagination';
import { usePagination } from '../../hooks/usePagination';
import { useAuth } from '../../contexts/AuthContext';
import { useAppData } from '../../contexts/AppDataContext';
import { formatCurrency, formatDate, formatDateTime } from '../../utils/formatters';

export default function HistoryPage() {
  const { user } = useAuth();
  const { attendanceEvents, pieceRateEntries, overtimeEntries } = useAppData();
  const [tab, setTab] = useState<'attendance' | 'work'>('attendance');

  const myAttendance = attendanceEvents
    .filter((a) => a.workerId === user?.id)
    .sort((a, b) => (a.deviceTimestamp < b.deviceTimestamp ? 1 : -1));
  const myWork = [
    ...pieceRateEntries.filter((p) => p.workerId === user?.id).map((p) => ({ id: p.id, date: p.workDate, detail: `${p.quantity} units × ${formatCurrency(p.rateSnapshot)} — ${p.taskType.replace('_', ' ')}`, verified: !!p.verifiedBy })),
    ...overtimeEntries.filter((o) => o.workerId === user?.id).map((o) => ({ id: o.id, date: o.workDate, detail: `${o.hours} hrs overtime`, verified: !!o.approvedBy })),
  ].sort((a, b) => (a.date < b.date ? 1 : -1));

  const attendancePage = usePagination(myAttendance, 10);
  const workPage = usePagination(myWork, 10);

  return (
    <div className="space-y-6">
      <PageHeader title="History" description="Your complete attendance and work-log history." />

      <Tabs
        items={[
          { key: 'attendance', label: 'Attendance history', count: myAttendance.length },
          { key: 'work', label: 'Work history', count: myWork.length },
        ]}
        active={tab}
        onChange={(k) => setTab(k as typeof tab)}
      />

      <Card padded={false}>
        {tab === 'attendance' ? (
          myAttendance.length === 0 ? (
            <EmptyState icon={<History size={22} />} title="No attendance recorded yet" />
          ) : (
            <>
              <ul className="divide-y divide-ink-100">
                {attendancePage.pageItems.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                    <span className="text-sm text-ink-600">{formatDateTime(a.deviceTimestamp)}</span>
                    <div className="flex items-center gap-2">
                      {a.acknowledged && <Badge tone="neutral">Acknowledged</Badge>}
                      <AttendancePill eventType={a.eventType} />
                    </div>
                  </li>
                ))}
              </ul>
              <div className="px-5 pb-4">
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
                <li key={w.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <div>
                    <p className="text-sm text-ink-700">{w.detail}</p>
                    <p className="text-xs text-ink-400">{formatDate(w.date)}</p>
                  </div>
                  <Badge tone={w.verified ? 'success' : 'warning'}>{w.verified ? 'Verified' : 'Awaiting verification'}</Badge>
                </li>
              ))}
            </ul>
            <div className="px-5 pb-4">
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
