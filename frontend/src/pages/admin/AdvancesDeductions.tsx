import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, HandCoins, MinusCircle } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import Tabs from '../../components/common/Tabs';
import Badge from '../../components/common/Badge';
import Avatar from '../../components/common/Avatar';
import Modal from '../../components/common/Modal';
import FormField from '../../components/forms/FormField';
import Select from '../../components/forms/Select';
import EmptyState from '../../components/common/EmptyState';
import { useAppData } from '../../contexts/AppDataContext';
import { formatCurrency, formatDate } from '../../utils/formatters';

const advanceSchema = z.object({
  workerId: z.string().min(1, 'Select a worker'),
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  reason: z.string().trim().min(3, 'Add a short reason'),
});
type AdvanceValues = z.infer<typeof advanceSchema>;

const deductionSchema = z.object({
  workerId: z.string().min(1, 'Select a worker'),
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  reason: z.string().trim().min(3, 'Add a short reason'),
  linkedAdvanceId: z.string().optional(),
});
type DeductionValues = z.infer<typeof deductionSchema>;

export default function AdvancesDeductions() {
  const { advances, deductions, workers, addAdvance, addDeduction } = useAppData();
  const [tab, setTab] = useState<'advances' | 'deductions'>('advances');
  const [advModalOpen, setAdvModalOpen] = useState(false);
  const [dedModalOpen, setDedModalOpen] = useState(false);

  const advForm = useForm<AdvanceValues>({ resolver: zodResolver(advanceSchema) });
  const dedForm = useForm<DeductionValues>({ resolver: zodResolver(deductionSchema) });

  const totalOutstanding = advances.reduce((s, a) => s + a.outstandingBalance, 0);
  const totalDeducted = deductions.reduce((s, d) => s + d.amount, 0);

  const nameOf = (id: string) => workers.find((w) => w.id === id)?.name ?? 'Unknown';

  return (
    <div className="space-y-6">
      <PageHeader title="Advances & Deductions" description="Every advance and deduction is its own permanent event — recoveries never edit the original record." />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        <Card className="flex items-center gap-4">
          <div className="rounded-lg bg-wage-100 text-wage-700 p-3">
            <HandCoins size={20} />
          </div>
          <div>
            <p className="text-sm text-ink-500">Outstanding advances</p>
            <p className="text-xl font-semibold text-ink-900">{formatCurrency(totalOutstanding)}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-4">
          <div className="rounded-lg bg-red-50 text-red-600 p-3">
            <MinusCircle size={20} />
          </div>
          <div>
            <p className="text-sm text-ink-500">Total deducted to date</p>
            <p className="text-xl font-semibold text-ink-900">{formatCurrency(totalDeducted)}</p>
          </div>
        </Card>
      </div>

      <Card padded={false}>
        <div className="flex items-center justify-between px-4 pt-2">
          <Tabs
            items={[
              { key: 'advances', label: 'Advances', count: advances.length },
              { key: 'deductions', label: 'Deductions', count: deductions.length },
            ]}
            active={tab}
            onChange={(k) => setTab(k as typeof tab)}
          />
          <Button
            size="sm"
            icon={<Plus size={14} />}
            onClick={() => {
              if (tab === 'advances') {
                advForm.reset({ workerId: workers[0]?.id ?? '', amount: 0, reason: '' });
                setAdvModalOpen(true);
              } else {
                dedForm.reset({ workerId: workers[0]?.id ?? '', amount: 0, reason: '', linkedAdvanceId: '' });
                setDedModalOpen(true);
              }
            }}
          >
            Add {tab === 'advances' ? 'advance' : 'deduction'}
          </Button>
        </div>

        {tab === 'advances' ? (
          advances.length === 0 ? (
            <EmptyState icon={<HandCoins size={24} />} title="No advances recorded" />
          ) : (
            <div className="overflow-x-auto p-2">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs font-medium text-ink-400 border-b border-ink-100">
                    <th className="px-3 py-3">Worker</th>
                    <th className="px-3 py-3">Amount</th>
                    <th className="px-3 py-3">Outstanding</th>
                    <th className="px-3 py-3">Reason</th>
                    <th className="px-3 py-3">Given on</th>
                  </tr>
                </thead>
                <tbody>
                  {advances.map((a) => (
                    <tr key={a.id} className="border-b border-ink-50 last:border-0 hover:bg-ink-50/60">
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={nameOf(a.workerId)} size={28} />
                          <span className="font-medium text-ink-800">{nameOf(a.workerId)}</span>
                        </div>
                      </td>
                      <td className="px-3 py-3 tabular-nums text-ink-700">{formatCurrency(a.amount)}</td>
                      <td className="px-3 py-3 tabular-nums">
                        <Badge tone={a.outstandingBalance > 0 ? 'warning' : 'success'}>
                          {formatCurrency(a.outstandingBalance)}
                        </Badge>
                      </td>
                      <td className="px-3 py-3 text-ink-500">{a.reason}</td>
                      <td className="px-3 py-3 text-ink-500">{formatDate(a.givenOn)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : deductions.length === 0 ? (
          <EmptyState icon={<MinusCircle size={24} />} title="No deductions recorded" />
        ) : (
          <div className="overflow-x-auto p-2">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-ink-400 border-b border-ink-100">
                  <th className="px-3 py-3">Worker</th>
                  <th className="px-3 py-3">Amount</th>
                  <th className="px-3 py-3">Linked advance</th>
                  <th className="px-3 py-3">Reason</th>
                  <th className="px-3 py-3">Applied on</th>
                </tr>
              </thead>
              <tbody>
                {deductions.map((d) => (
                  <tr key={d.id} className="border-b border-ink-50 last:border-0 hover:bg-ink-50/60">
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={nameOf(d.workerId)} size={28} />
                        <span className="font-medium text-ink-800">{nameOf(d.workerId)}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 tabular-nums text-ink-700">{formatCurrency(d.amount)}</td>
                    <td className="px-3 py-3">
                      {d.linkedAdvanceId ? <Badge tone="info">Advance recovery</Badge> : <Badge tone="neutral">Standalone</Badge>}
                    </td>
                    <td className="px-3 py-3 text-ink-500">{d.reason}</td>
                    <td className="px-3 py-3 text-ink-500">{formatDate(d.appliedOn)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal open={advModalOpen} onClose={() => setAdvModalOpen(false)} title="Give an advance">
        <form
          onSubmit={advForm.handleSubmit((v) => {
            addAdvance({ ...v, approvedBy: 'u-adm-1' });
            setAdvModalOpen(false);
          })}
          className="space-y-4"
          noValidate
        >
          <FormField label="Worker" htmlFor="adv-workerId" error={advForm.formState.errors.workerId?.message}>
            <Select id="adv-workerId" {...advForm.register('workerId')}>
              {workers.filter((w) => w.active).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Amount (₹)" htmlFor="adv-amount" error={advForm.formState.errors.amount?.message}>
            <input id="adv-amount" type="number" step="1" className="input" {...advForm.register('amount')} />
          </FormField>
          <FormField label="Reason" htmlFor="adv-reason" error={advForm.formState.errors.reason?.message}>
            <input id="adv-reason" className="input" {...advForm.register('reason')} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAdvModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Give advance</Button>
          </div>
        </form>
      </Modal>

      <Modal open={dedModalOpen} onClose={() => setDedModalOpen(false)} title="Apply a deduction">
        <form
          onSubmit={dedForm.handleSubmit((v) => {
            addDeduction({ ...v, linkedAdvanceId: v.linkedAdvanceId || null });
            setDedModalOpen(false);
          })}
          className="space-y-4"
          noValidate
        >
          <FormField label="Worker" htmlFor="ded-workerId" error={dedForm.formState.errors.workerId?.message}>
            <Select id="ded-workerId" {...dedForm.register('workerId')}>
              {workers.filter((w) => w.active).map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Link to an advance (optional)" htmlFor="ded-linkedAdvanceId">
            <Select id="ded-linkedAdvanceId" {...dedForm.register('linkedAdvanceId')}>
              <option value="">No — standalone deduction</option>
              {advances.filter((a) => a.outstandingBalance > 0).map((a) => (
                <option key={a.id} value={a.id}>
                  {nameOf(a.workerId)} — {formatCurrency(a.outstandingBalance)} outstanding
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Amount (₹)" htmlFor="ded-amount" error={dedForm.formState.errors.amount?.message}>
            <input id="ded-amount" type="number" step="1" className="input" {...dedForm.register('amount')} />
          </FormField>
          <FormField label="Reason" htmlFor="ded-reason" error={dedForm.formState.errors.reason?.message}>
            <input id="ded-reason" className="input" {...dedForm.register('reason')} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setDedModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Apply deduction</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
