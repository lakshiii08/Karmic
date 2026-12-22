import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Pencil, UserX, UserCheck } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import SearchInput from '../../components/common/SearchInput';
import Select from '../../components/forms/Select';
import FormField from '../../components/forms/FormField';
import Avatar from '../../components/common/Avatar';
import Badge from '../../components/common/Badge';
import Dropdown from '../../components/common/Dropdown';
import Modal from '../../components/common/Modal';
import ConfirmDialog from '../../components/common/ConfirmDialog';
import Pagination from '../../components/common/Pagination';
import EmptyState from '../../components/common/EmptyState';
import { usePagination } from '../../hooks/usePagination';
import { useAppData } from '../../contexts/AppDataContext';
import { formatCurrency, formatDate } from '../../utils/formatters';
import type { User } from '../../types';

const schema = z.object({
  name: z.string().trim().min(2, 'Enter the worker\'s full name'),
  phone: z.string().trim().regex(/^\d{10}$/, 'Enter a valid 10-digit phone number'),
  siteId: z.string().min(1, 'Select a worksite'),
  wageType: z.enum(['daily', 'piece_rate', 'hourly']),
  dailyRate: z.coerce.number().min(0, 'Rate must be 0 or more'),
});
type FormValues = z.infer<typeof schema>;

export default function WorkerManagement() {
  const { workers, sites, addWorker, updateWorker, setWorkerActive } = useAppData();
  const [search, setSearch] = useState('');
  const [siteFilter, setSiteFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingWorker, setEditingWorker] = useState<User | null>(null);
  const [statusAction, setStatusAction] = useState<{ worker: User; nextActive: boolean } | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { wageType: 'daily', dailyRate: 600 } });

  const filtered = useMemo(() => {
    return workers.filter((w) => {
      if (w.role !== 'worker') return false;
      const matchesSearch =
        w.name.toLowerCase().includes(search.toLowerCase()) || w.phone.includes(search.trim());
      const matchesSite = siteFilter === 'all' || w.siteId === siteFilter;
      const matchesStatus = statusFilter === 'all' || (statusFilter === 'active' ? w.active : !w.active);
      return matchesSearch && matchesSite && matchesStatus;
    });
  }, [workers, search, siteFilter, statusFilter]);

  const { page, pageCount, pageItems, setPage, totalItems, pageSize } = usePagination(filtered, 8);

  const openAddModal = () => {
    setEditingWorker(null);
    reset({ name: '', phone: '', siteId: sites[0]?.id ?? '', wageType: 'daily', dailyRate: 600 });
    setModalOpen(true);
  };

  const openEditModal = (worker: User) => {
    setEditingWorker(worker);
    reset({
      name: worker.name,
      phone: worker.phone,
      siteId: worker.siteId ?? '',
      wageType: (worker.wageType ?? 'daily') as FormValues['wageType'],
      dailyRate: worker.dailyRate ?? 0,
    });
    setModalOpen(true);
  };

  const onSubmit = async (values: FormValues) => {
    if (editingWorker) {
      await updateWorker(editingWorker.id, values);
    } else {
      await addWorker(values);
    }
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Worker Management"
        description="Add, edit, and manage workers across all worksites. Deactivating a worker preserves their full history."
        action={
          <Button icon={<Plus size={16} />} onClick={openAddModal}>
            Add worker
          </Button>
        }
      />

      <Card padded={false}>
        <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-ink-100">
          <div className="flex-1 min-w-[200px]">
            <SearchInput value={search} onChange={setSearch} placeholder="Search by name or phone…" />
          </div>
          <Select value={siteFilter} onChange={(e) => setSiteFilter(e.target.value)} className="sm:w-48">
            <option value="all">All worksites</option>
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <Select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)} className="sm:w-40">
            <option value="all">All statuses</option>
            <option value="active">Active</option>
            <option value="inactive">Deactivated</option>
          </Select>
        </div>

        {pageItems.length === 0 ? (
          <EmptyState icon={<UserX size={24} />} title="No workers found" description="Try adjusting your search or filters." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-ink-400 border-b border-ink-100">
                  <th className="px-4 py-3">Worker</th>
                  <th className="px-4 py-3">Worksite</th>
                  <th className="px-4 py-3">Wage type</th>
                  <th className="px-4 py-3">Rate</th>
                  <th className="px-4 py-3">Joined</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 w-10" />
                </tr>
              </thead>
              <tbody>
                {pageItems.map((w) => (
                  <tr key={w.id} className="border-b border-ink-50 last:border-0 hover:bg-ink-50/60">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={w.name} color={w.avatarColor} size={32} />
                        <div className="min-w-0">
                          <p className="font-medium text-ink-800 truncate">{w.name}</p>
                          <p className="text-xs text-ink-400">{w.phone}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-ink-600">{sites.find((s) => s.id === w.siteId)?.name ?? '—'}</td>
                    <td className="px-4 py-3 text-ink-600 capitalize">{w.wageType?.replace('_', ' ')}</td>
                    <td className="px-4 py-3 text-ink-600">
                      {w.wageType === 'piece_rate' ? 'Per unit' : formatCurrency(w.dailyRate ?? 0)}
                    </td>
                    <td className="px-4 py-3 text-ink-500">{formatDate(w.joinedOn)}</td>
                    <td className="px-4 py-3">
                      <Badge tone={w.active ? 'success' : 'neutral'} icon={w.active ? <UserCheck size={12} /> : <UserX size={12} />}>
                        {w.active ? 'Active' : 'Deactivated'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <Dropdown
                        actions={[
                          { label: 'Edit details', icon: <Pencil size={14} />, onClick: () => openEditModal(w) },
                          w.active
                            ? {
                                label: 'Deactivate',
                                icon: <UserX size={14} />,
                                tone: 'danger',
                                onClick: () => setStatusAction({ worker: w, nextActive: false }),
                              }
                            : {
                                label: 'Reactivate',
                                icon: <UserCheck size={14} />,
                                onClick: () => setStatusAction({ worker: w, nextActive: true }),
                              },
                        ]}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="px-4 pb-4">
          <Pagination page={page} pageCount={pageCount} onPageChange={setPage} totalItems={totalItems} pageSize={pageSize} />
        </div>
      </Card>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingWorker ? 'Edit worker' : 'Add a new worker'}
        description={editingWorker ? undefined : 'They will be recorded with a new worker profile. No history is ever deleted once added.'}
      >
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <FormField label="Full name" htmlFor="name" error={errors.name?.message}>
            <input id="name" className="input" {...register('name')} />
          </FormField>
          <FormField label="Phone number" htmlFor="phone" error={errors.phone?.message}>
            <input id="phone" className="input" {...register('phone')} />
          </FormField>
          <FormField label="Worksite" htmlFor="siteId" error={errors.siteId?.message}>
            <Select id="siteId" {...register('siteId')}>
              <option value="">Select a worksite</option>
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
            <FormField label="Base rate (₹)" htmlFor="dailyRate" error={errors.dailyRate?.message} hint="Ignored for piece-rate">
              <input id="dailyRate" type="number" step="1" className="input" {...register('dailyRate')} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              {editingWorker ? 'Save changes' : 'Add worker'}
            </Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={!!statusAction}
        title={statusAction?.nextActive ? 'Reactivate worker?' : 'Deactivate worker?'}
        message={
          statusAction?.nextActive
            ? `${statusAction.worker.name} will be able to log in and be assigned new work again. Their full attendance, wage and ledger history is unaffected — nothing was ever deleted.`
            : `${statusAction?.worker.name ?? 'This worker'} will no longer be able to log in or be assigned new work, but all their attendance, wage and ledger history will be preserved exactly as-is. Workers are never permanently deleted, to keep the audit trail intact.`
        }
        confirmLabel={statusAction?.nextActive ? 'Reactivate' : 'Deactivate'}
        tone={statusAction?.nextActive ? 'primary' : 'danger'}
        onConfirm={() => {
          if (statusAction) setWorkerActive(statusAction.worker.id, statusAction.nextActive);
          setStatusAction(null);
        }}
        onCancel={() => setStatusAction(null)}
      />
    </div>
  );
}
