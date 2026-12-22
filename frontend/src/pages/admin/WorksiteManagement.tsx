import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Plus, Building2, MapPin, Users as UsersIcon } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import Modal from '../../components/common/Modal';
import FormField from '../../components/forms/FormField';
import Select from '../../components/forms/Select';
import { useAppData } from '../../contexts/AppDataContext';
import { formatDate } from '../../utils/formatters';

const schema = z.object({
  name: z.string().trim().min(2, 'Enter a worksite name'),
  location: z.string().trim().min(2, 'Enter a location'),
  supervisorId: z.string().min(1, 'Assign a supervisor'),
});
type FormValues = z.infer<typeof schema>;

export default function WorksiteManagement() {
  const { sites, workers, addSite } = useAppData();
  const [modalOpen, setModalOpen] = useState(false);
  const supervisors = workers.filter((w) => w.role === 'supervisor');

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const onSubmit = async (values: FormValues) => {
    await addSite(values);
    setModalOpen(false);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Worksite Management"
        description="Manage all active and paused worksites, and see how many workers are assigned to each."
        action={
          <Button
            icon={<Plus size={16} />}
            onClick={() => {
              reset({ name: '', location: '', supervisorId: '' });
              setModalOpen(true);
            }}
          >
            Add worksite
          </Button>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {sites.map((site) => {
          const workerCount = workers.filter((w) => w.role === 'worker' && w.siteId === site.id && w.active).length;
          return (
            <Card key={site.id} hoverable>
              <div className="flex items-start justify-between mb-3">
                <div className="rounded-lg bg-karmic-50 text-karmic-700 p-2.5">
                  <Building2 size={20} />
                </div>
                <Badge tone={site.status === 'active' ? 'success' : 'neutral'}>
                  {site.status === 'active' ? 'Active' : 'Paused'}
                </Badge>
              </div>
              <h3 className="text-base font-semibold text-ink-900">{site.name}</h3>
              <p className="flex items-center gap-1.5 text-sm text-ink-500 mt-1">
                <MapPin size={13} /> {site.location}
              </p>
              <div className="flex items-center justify-between mt-4 pt-4 border-t border-ink-100">
                <p className="flex items-center gap-1.5 text-sm text-ink-600">
                  <UsersIcon size={14} /> {workerCount} worker{workerCount === 1 ? '' : 's'}
                </p>
                <p className="text-xs text-ink-400">Since {formatDate(site.startedOn)}</p>
              </div>
            </Card>
          );
        })}
      </div>

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title="Add a new worksite">
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <FormField label="Worksite name" htmlFor="name" error={errors.name?.message}>
            <input id="name" className="input" {...register('name')} />
          </FormField>
          <FormField label="Location" htmlFor="location" error={errors.location?.message}>
            <input id="location" className="input" {...register('location')} />
          </FormField>
          <FormField label="Supervisor" htmlFor="supervisorId" error={errors.supervisorId?.message}>
            <Select id="supervisorId" {...register('supervisorId')}>
              <option value="">Select a supervisor</option>
              {supervisors.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={isSubmitting}>
              Add worksite
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
