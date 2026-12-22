import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Hammer, Clock3, PlusCircle } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card, { CardHeader } from '../../components/common/Card';
import Button from '../../components/common/Button';
import Tabs from '../../components/common/Tabs';
import Select from '../../components/forms/Select';
import FormField from '../../components/forms/FormField';
import Avatar from '../../components/common/Avatar';
import Badge from '../../components/common/Badge';
import { SyncStatusPill } from '../../components/common/StatusPill';
import EmptyState from '../../components/common/EmptyState';
import { useAuth } from '../../contexts/AuthContext';
import { useAppData } from '../../contexts/AppDataContext';
import { todayKey } from '../../utils/dates';
import { formatCurrency, formatDate } from '../../utils/formatters';

const pieceSchema = z.object({
  workerId: z.string().min(1, 'Select a worker'),
  taskType: z.string().trim().min(2, 'Enter a task type'),
  quantity: z.coerce.number().positive('Enter a quantity greater than 0'),
  rateSnapshot: z.coerce.number().positive('Enter a rate greater than 0'),
});
type PieceValues = z.infer<typeof pieceSchema>;

const otSchema = z.object({
  workerId: z.string().min(1, 'Select a worker'),
  hours: z.coerce.number().positive('Enter hours greater than 0').max(8, 'Max 8 overtime hours per day'),
});
type OtValues = z.infer<typeof otSchema>;

export default function WorkLogPage() {
  const { user } = useAuth();
  const { sites, workers, pieceRateEntries, overtimeEntries, recordPieceRate, recordOvertime } = useAppData();
  const [tab, setTab] = useState<'piece' | 'overtime' | 'history'>('piece');

  const mySite = sites.find((s) => s.supervisorId === user?.id) ?? sites[0];
  const siteWorkers = workers.filter((w) => w.role === 'worker' && w.siteId === mySite?.id && w.active);
  // Piece-rate output can be logged for any worker at the site: the rate is captured on each entry,
  // and the backend has no per-worker wage type (that is a per-site wage policy concept).
  const pieceWorkers = siteWorkers;
  // Work dates are local calendar dates, not UTC (which is a day behind for part of the Indian morning).
  const today = todayKey();

  const pieceForm = useForm<PieceValues>({ resolver: zodResolver(pieceSchema), defaultValues: { workerId: pieceWorkers[0]?.id ?? '', taskType: 'brick_laying', quantity: 20, rateSnapshot: 18 } });
  const otForm = useForm<OtValues>({ resolver: zodResolver(otSchema), defaultValues: { workerId: siteWorkers[0]?.id ?? '', hours: 2 } });

  const nameOf = (id: string) => workers.find((w) => w.id === id)?.name ?? 'Unknown';

  const siteEntries = [
    ...pieceRateEntries.filter((p) => siteWorkers.some((w) => w.id === p.workerId)).map((p) => ({ kind: 'Piece-rate', id: p.id, workerId: p.workerId, detail: `${p.quantity} × ${formatCurrency(p.rateSnapshot)} (${p.taskType.replace('_', ' ')})`, date: p.workDate, syncStatus: p.syncStatus })),
    ...overtimeEntries.filter((o) => siteWorkers.some((w) => w.id === o.workerId)).map((o) => ({ kind: 'Overtime', id: o.id, workerId: o.workerId, detail: `${o.hours} hrs${o.approvedBy ? '' : ' (pending approval)'}`, date: o.workDate, syncStatus: o.syncStatus })),
  ].sort((a, b) => (a.date < b.date ? 1 : -1));

  return (
    <div className="space-y-6">
      <PageHeader title="Work Log" description="Log piece-rate output and overtime, and review recent entries for your worksite." />

      <Tabs
        items={[
          { key: 'piece', label: 'Piece-rate entry' },
          { key: 'overtime', label: 'Overtime entry' },
          { key: 'history', label: 'History', count: siteEntries.length },
        ]}
        active={tab}
        onChange={(k) => setTab(k as typeof tab)}
      />

      {tab === 'piece' && (
        <Card className="max-w-lg">
          <CardHeader title="Log piece-rate output" subtitle="Captures task type, quantity, and the rate in effect right now" />
          {pieceWorkers.length === 0 ? (
            <EmptyState icon={<Hammer size={22} />} title="No workers at this site yet" />
          ) : (
            <form
              onSubmit={pieceForm.handleSubmit((v) => {
                recordPieceRate({ ...v, recordedBy: user!.id, workDate: today });
                pieceForm.reset({ ...v, quantity: 0 });
              })}
              className="space-y-4"
              noValidate
            >
              <FormField label="Worker" htmlFor="pr-workerId" error={pieceForm.formState.errors.workerId?.message}>
                <Select id="pr-workerId" {...pieceForm.register('workerId')}>
                  {pieceWorkers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label="Task type" htmlFor="pr-taskType" error={pieceForm.formState.errors.taskType?.message}>
                <input id="pr-taskType" className="input" {...pieceForm.register('taskType')} />
              </FormField>
              <div className="grid grid-cols-2 gap-4">
                <FormField label="Quantity" htmlFor="pr-quantity" error={pieceForm.formState.errors.quantity?.message}>
                  <input id="pr-quantity" type="number" step="1" className="input" {...pieceForm.register('quantity')} />
                </FormField>
                <FormField label="Rate (₹/unit)" htmlFor="pr-rate" error={pieceForm.formState.errors.rateSnapshot?.message}>
                  <input id="pr-rate" type="number" step="0.5" className="input" {...pieceForm.register('rateSnapshot')} />
                </FormField>
              </div>
              <Button type="submit" icon={<PlusCircle size={16} />} className="w-full">
                Log output
              </Button>
            </form>
          )}
        </Card>
      )}

      {tab === 'overtime' && (
        <Card className="max-w-lg">
          <CardHeader title="Log overtime" subtitle="Requires a supervisor/admin approver before it counts toward wages" />
          <form
            onSubmit={otForm.handleSubmit((v) => {
              recordOvertime({ ...v, workDate: today, approvedBy: user!.id });
              otForm.reset({ ...v, hours: 0 });
            })}
            className="space-y-4"
            noValidate
          >
            <FormField label="Worker" htmlFor="ot-workerId" error={otForm.formState.errors.workerId?.message}>
              <Select id="ot-workerId" {...otForm.register('workerId')}>
                {siteWorkers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Hours" htmlFor="ot-hours" error={otForm.formState.errors.hours?.message}>
              <input id="ot-hours" type="number" step="0.5" className="input" {...otForm.register('hours')} />
            </FormField>
            <Button type="submit" icon={<Clock3 size={16} />} className="w-full">
              Log & approve overtime
            </Button>
          </form>
        </Card>
      )}

      {tab === 'history' && (
        <Card padded={false}>
          {siteEntries.length === 0 ? (
            <EmptyState icon={<Hammer size={22} />} title="No work log entries yet" />
          ) : (
            <div className="overflow-x-auto px-1 pb-2">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs font-medium text-ink-400 border-b border-ink-100">
                    <th className="px-3 py-2.5">Worker</th>
                    <th className="px-3 py-2.5">Type</th>
                    <th className="px-3 py-2.5">Detail</th>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Sync</th>
                  </tr>
                </thead>
                <tbody>
                  {siteEntries.slice(0, 40).map((e) => (
                    <tr key={e.id} className="border-b border-ink-50 last:border-0">
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={nameOf(e.workerId)} size={26} />
                          <span className="text-ink-700">{nameOf(e.workerId)}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge tone={e.kind === 'Piece-rate' ? 'info' : 'wage'}>{e.kind}</Badge>
                      </td>
                      <td className="px-3 py-2.5 text-ink-600">{e.detail}</td>
                      <td className="px-3 py-2.5 text-ink-500">{formatDate(e.date)}</td>
                      <td className="px-3 py-2.5">
                        <SyncStatusPill status={e.syncStatus} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
