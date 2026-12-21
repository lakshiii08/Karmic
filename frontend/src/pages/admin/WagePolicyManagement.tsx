import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, ScrollText } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card, { CardHeader } from '../../components/common/Card';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import Modal from '../../components/common/Modal';
import FormField from '../../components/forms/FormField';
import Select from '../../components/forms/Select';
import { useAppData } from '../../contexts/AppDataContext';
import { formatCurrency, formatDate } from '../../utils/formatters';

const schema = z.object({
  siteId: z.string().min(1, 'Select a worksite'),
  wageType: z.enum(['daily', 'piece_rate', 'hourly']),
  baseRate: z.coerce.number().positive('Rate must be greater than 0'),
  overtimeMultiplier: z.coerce.number().min(1, 'Multiplier must be at least 1'),
  effectiveFrom: z.string().min(1, 'Select an effective date'),
  taskType: z.string().optional(),
});
type FormValues = z.infer<typeof schema>;

export default function WagePolicyManagement() {
  const { sites, wagePolicies, addWagePolicy } = useAppData();
  const [modalOpen, setModalOpen] = useState(false);

  const {
    register,
    handleSubmit,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { wageType: 'daily', overtimeMultiplier: 1.5, effectiveFrom: new Date().toISOString().slice(0, 10) },
  });
  const wageType = watch('wageType');

  const onSubmit = (values: FormValues) => {
    addWagePolicy({ ...values, createdBy: 'u-adm-1' });
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Wage Policy Management"
        description="Every policy change creates a new, effective-dated version. Past wage statements stay reproducible exactly as originally calculated."
        action={
          <Button
            icon={<Plus size={16} />}
            onClick={() => {
              reset({ siteId: sites[0]?.id ?? '', wageType: 'daily', baseRate: 600, overtimeMultiplier: 1.5, effectiveFrom: new Date().toISOString().slice(0, 10), taskType: '' });
              setModalOpen(true);
            }}
          >
            New policy version
          </Button>
        }
      />

      <div className="space-y-5">
        {sites.map((site) => {
          const policies = wagePolicies
            .filter((p) => p.siteId === site.id)
            .sort((a, b) => (a.effectiveFrom < b.effectiveFrom ? 1 : -1));
          return (
            <Card key={site.id}>
              <CardHeader title={site.name} subtitle={site.location} action={<Badge tone="karmic" icon={<ScrollText size={12} />}>{policies.length} versions</Badge>} />
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs font-medium text-ink-400 border-b border-ink-100">
                      <th className="py-2 pr-4">Wage type</th>
                      <th className="py-2 pr-4">Rate</th>
                      <th className="py-2 pr-4">OT multiplier</th>
                      <th className="py-2 pr-4">Effective from</th>
                      <th className="py-2 pr-4">Effective to</th>
                      <th className="py-2 pr-4">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {policies.map((p) => (
                      <tr key={p.id} className="border-b border-ink-50 last:border-0">
                        <td className="py-2.5 pr-4 capitalize text-ink-700">
                          {p.wageType.replace('_', ' ')}
                          {p.taskType && <span className="text-ink-400"> · {p.taskType.replace('_', ' ')}</span>}
                        </td>
                        <td className="py-2.5 pr-4 text-ink-700 tabular-nums">
                          {p.wageType === 'piece_rate' ? `${formatCurrency(p.baseRate)}/unit` : formatCurrency(p.baseRate)}
                        </td>
                        <td className="py-2.5 pr-4 text-ink-600">{p.overtimeMultiplier}×</td>
                        <td className="py-2.5 pr-4 text-ink-600">{formatDate(p.effectiveFrom)}</td>
                        <td className="py-2.5 pr-4 text-ink-600">{p.effectiveTo ? formatDate(p.effectiveTo) : '—'}</td>
                        <td className="py-2.5 pr-4">
                          <Badge tone={p.effectiveTo ? 'neutral' : 'success'}>{p.effectiveTo ? 'Superseded' : 'Current'}</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          );
        })}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Create a new wage policy version" description="This supersedes the current policy of the same type and site from the effective date onward.">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <FormField label="Worksite" htmlFor="siteId" error={errors.siteId?.message}>
            <Select id="siteId" {...register('siteId')}>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Wage type" htmlFor="wageType" error={errors.wageType?.message}>
              <Select id="wageType" {...register('wageType')}>
                <option value="daily">Daily</option>
                <option value="piece_rate">Piece-rate</option>
                <option value="hourly">Hourly</option>
              </Select>
            </FormField>
            <FormField label="Overtime multiplier" htmlFor="overtimeMultiplier" error={errors.overtimeMultiplier?.message}>
              <input id="overtimeMultiplier" type="number" step="0.1" className="input" {...register('overtimeMultiplier')} />
            </FormField>
          </div>
          {wageType === 'piece_rate' && (
            <FormField label="Task type" htmlFor="taskType" hint="E.g. brick_laying, tile_fixing">
              <input id="taskType" className="input" {...register('taskType')} />
            </FormField>
          )}
          <div className="grid grid-cols-2 gap-4">
            <FormField label={wageType === 'piece_rate' ? 'Rate per unit (₹)' : 'Base rate (₹)'} htmlFor="baseRate" error={errors.baseRate?.message}>
              <input id="baseRate" type="number" step="0.5" className="input" {...register('baseRate')} />
            </FormField>
            <FormField label="Effective from" htmlFor="effectiveFrom" error={errors.effectiveFrom?.message}>
              <input id="effectiveFrom" type="date" className="input" {...register('effectiveFrom')} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              Create version
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
