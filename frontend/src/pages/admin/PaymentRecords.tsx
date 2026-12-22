import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Wallet, Landmark, Smartphone, Banknote } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import SearchInput from '../../components/common/SearchInput';
import Select from '../../components/forms/Select';
import FormField from '../../components/forms/FormField';
import Avatar from '../../components/common/Avatar';
import Badge from '../../components/common/Badge';
import Modal from '../../components/common/Modal';
import Pagination from '../../components/common/Pagination';
import EmptyState from '../../components/common/EmptyState';
import { usePagination } from '../../hooks/usePagination';
import { useAppData } from '../../contexts/AppDataContext';
import { formatCurrency, formatDate } from '../../utils/formatters';

const schema = z.object({
  workerId: z.string().min(1, 'Select a worker'),
  amount: z.coerce.number().positive('Amount must be greater than 0'),
  periodStart: z.string().min(1, 'Select a start date'),
  periodEnd: z.string().min(1, 'Select an end date'),
  method: z.enum(['cash', 'bank_transfer', 'upi', 'cheque']),
});
type FormValues = z.infer<typeof schema>;

const METHOD_ICON = { cash: Banknote, bank_transfer: Landmark, upi: Smartphone, cheque: Wallet };

export default function PaymentRecords() {
  const { payments, workers, sites, recordPayment } = useAppData();
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const workerOptions = workers.filter((worker) => worker.role === 'worker' && worker.active);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { method: 'bank_transfer' } });

  const enriched = useMemo(
    () =>
      payments
        .map((payment) => ({ payment, worker: workers.find((w) => w.id === payment.workerId) ?? null }))
        // Never hide a real payment just because the current worker directory
        // snapshot is incomplete; show an identifiable fallback instead.
        .sort((a, b) => (a.payment.paidAt < b.payment.paidAt ? 1 : -1)),
    [payments, workers],
  );

  const filtered = enriched.filter((entry) => {
    const workerName = entry.worker?.name ?? `Worker ${entry.payment.workerId.slice(0, 8)}`;
    const matchesSearch = workerName.toLowerCase().includes(search.toLowerCase());
    const matchesMethod = methodFilter === 'all' || entry.payment.method === methodFilter;
    return matchesSearch && matchesMethod;
  });

  const { page, pageCount, pageItems, setPage, totalItems, pageSize } = usePagination(filtered, 8);

  const totalPaid = payments.reduce((s, p) => s + p.amount, 0);

  const onSubmit = async (values: FormValues) => {
    const recorded = await recordPayment(values);
    // Keep the modal open when the API rejected the payment. The user can
    // correct dates/amounts instead of silently losing the form state.
    if (recorded) setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Payment Records"
        description="Payments are recorded here for tracking — this is bookkeeping, not an actual disbursement gateway."
        action={
          <Button
            icon={<Plus size={16} />}
            onClick={() => {
              reset({ workerId: workerOptions[0]?.id ?? '', amount: 0, periodStart: '', periodEnd: '', method: 'bank_transfer' });
              setModalOpen(true);
            }}
          >
            Record payment
          </Button>
        }
      />

      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-ink-500">Total recorded payments</p>
          <p className="text-2xl font-semibold text-ink-900 mt-0.5">{formatCurrency(totalPaid)}</p>
        </div>
        <p className="text-xs text-ink-400 max-w-xs text-right">
          {payments.length} payment{payments.length === 1 ? '' : 's'} recorded across {sites.length} worksites
        </p>
      </Card>

      <Card padded={false}>
        <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-ink-100">
          <div className="flex-1 min-w-[200px]">
            <SearchInput value={search} onChange={setSearch} placeholder="Search by worker name…" />
          </div>
          <Select value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)} className="sm:w-48">
            <option value="all">All methods</option>
            <option value="cash">Cash</option>
            <option value="bank_transfer">Bank transfer</option>
            <option value="upi">UPI</option>
            <option value="cheque">Cheque</option>
          </Select>
        </div>

        {pageItems.length === 0 ? (
          <EmptyState icon={<Wallet size={24} />} title="No payments found" description="Try adjusting your search or filters." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-ink-400 border-b border-ink-100">
                  <th className="px-4 py-3">Worker</th>
                  <th className="px-4 py-3">Period</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Recorded on</th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map(({ payment, worker }) => {
                  const Icon = METHOD_ICON[payment.method];
                  const workerName = worker?.name ?? `Unknown worker (${payment.workerId.slice(0, 8)})`;
                  const workerColor = worker?.avatarColor ?? '#64748b';
                  return (
                    <tr key={payment.id} className="border-b border-ink-50 last:border-0 hover:bg-ink-50/60">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar name={workerName} color={workerColor} size={30} />
                          <span className="font-medium text-ink-800">{workerName}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-ink-500">
                        {formatDate(payment.periodStart)} – {formatDate(payment.periodEnd)}
                      </td>
                      <td className="px-4 py-3 font-medium text-ink-900 tabular-nums">{formatCurrency(payment.amount)}</td>
                      <td className="px-4 py-3">
                        <span className="flex items-center gap-1.5 text-ink-600 capitalize">
                          <Icon size={14} /> {payment.method.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <Badge tone="success">Recorded</Badge>
                      </td>
                      <td className="px-4 py-3 text-ink-500">{formatDate(payment.paidAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-4 pb-4">
          <Pagination page={page} pageCount={pageCount} onPageChange={setPage} totalItems={totalItems} pageSize={pageSize} />
        </div>
      </Card>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Record a payment" description="This marks the amount as paid in KARMIC's records. No money is actually transferred by this action.">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <FormField label="Worker" htmlFor="workerId" error={errors.workerId?.message}>
            <Select id="workerId" {...register('workerId')}>
              {workerOptions.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </Select>
          </FormField>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Period start" htmlFor="periodStart" error={errors.periodStart?.message}>
              <input id="periodStart" type="date" className="input" {...register('periodStart')} />
            </FormField>
            <FormField label="Period end" htmlFor="periodEnd" error={errors.periodEnd?.message}>
              <input id="periodEnd" type="date" className="input" {...register('periodEnd')} />
            </FormField>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <FormField label="Amount (₹)" htmlFor="amount" error={errors.amount?.message}>
              <input id="amount" type="number" step="1" className="input" {...register('amount')} />
            </FormField>
            <FormField label="Method" htmlFor="method" error={errors.method?.message}>
              <Select id="method" {...register('method')}>
                <option value="bank_transfer">Bank transfer</option>
                <option value="upi">UPI</option>
                <option value="cash">Cash</option>
                <option value="cheque">Cheque</option>
              </Select>
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              Record payment
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
