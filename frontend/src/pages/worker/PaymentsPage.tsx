import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Receipt, HandCoins, MinusCircle, AlertCircle } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card from '../../components/common/Card';
import Tabs from '../../components/common/Tabs';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import Modal from '../../components/common/Modal';
import FormField from '../../components/forms/FormField';
import EmptyState from '../../components/common/EmptyState';
import { useAuth } from '../../contexts/AuthContext';
import { useAppData } from '../../contexts/AppDataContext';
import { formatCurrency, formatDate } from '../../utils/formatters';

export default function PaymentsPage() {
  const { user } = useAuth();
  const { payments, advances, deductions, disputes, raiseDispute } = useAppData();
  const [tab, setTab] = useState<'payments' | 'advances' | 'deductions'>('payments');
  const [disputeModal, setDisputeModal] = useState<{ id: string; label: string } | null>(null);

  const myPayments = payments.filter((p) => p.workerId === user?.id).sort((a, b) => (a.paidAt < b.paidAt ? 1 : -1));
  const myAdvances = advances.filter((a) => a.workerId === user?.id);
  const myDeductions = deductions.filter((d) => d.workerId === user?.id);
  const myDisputes = disputes.filter((d) => d.workerId === user?.id);

  const { register, handleSubmit, reset } = useForm<{ description: string }>();

  const disputedIds = new Set(myDisputes.map((d) => d.relatedEntryId));

  return (
    <div className="space-y-6">
      <PageHeader title="Payments & Advances" description="Your recorded payments, advances, and deductions — with the reason always attached." />

      <Tabs
        items={[
          { key: 'payments', label: 'Payment history', count: myPayments.length },
          { key: 'advances', label: 'Advances', count: myAdvances.length },
          { key: 'deductions', label: 'Deductions', count: myDeductions.length },
        ]}
        active={tab}
        onChange={(k) => setTab(k as typeof tab)}
      />

      <Card padded={false}>
        {tab === 'payments' &&
          (myPayments.length === 0 ? (
            <EmptyState icon={<Receipt size={22} />} title="No payments recorded yet" />
          ) : (
            <ul className="divide-y divide-ink-100">
              {myPayments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3.5">
                  <div>
                    <p className="text-sm font-medium text-ink-800">{formatCurrency(p.amount)}</p>
                    <p className="text-xs text-ink-400">
                      {formatDate(p.periodStart)} – {formatDate(p.periodEnd)} · {p.method.replace('_', ' ')}
                    </p>
                  </div>
                  <Badge tone="success">Recorded</Badge>
                </li>
              ))}
            </ul>
          ))}

        {tab === 'advances' &&
          (myAdvances.length === 0 ? (
            <EmptyState icon={<HandCoins size={22} />} title="No advances on record" />
          ) : (
            <ul className="divide-y divide-ink-100">
              {myAdvances.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-3.5 flex-wrap">
                  <div>
                    <p className="text-sm font-medium text-ink-800">{formatCurrency(a.amount)} — {a.reason}</p>
                    <p className="text-xs text-ink-400">Given on {formatDate(a.givenOn)}</p>
                  </div>
                  <Badge tone={a.outstandingBalance > 0 ? 'warning' : 'success'}>
                    {a.outstandingBalance > 0 ? `${formatCurrency(a.outstandingBalance)} outstanding` : 'Fully recovered'}
                  </Badge>
                </li>
              ))}
            </ul>
          ))}

        {tab === 'deductions' &&
          (myDeductions.length === 0 ? (
            <EmptyState icon={<MinusCircle size={22} />} title="No deductions on record" />
          ) : (
            <ul className="divide-y divide-ink-100">
              {myDeductions.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 px-5 py-3.5 flex-wrap">
                  <div>
                    <p className="text-sm font-medium text-ink-800">{formatCurrency(d.amount)} — {d.reason}</p>
                    <p className="text-xs text-ink-400">Applied on {formatDate(d.appliedOn)}</p>
                  </div>
                  {disputedIds.has(d.id) ? (
                    <Badge tone="info">Dispute raised</Badge>
                  ) : (
                    <Button size="sm" variant="secondary" icon={<AlertCircle size={13} />} onClick={() => setDisputeModal({ id: d.id, label: `${formatCurrency(d.amount)} deduction on ${formatDate(d.appliedOn)}` })}>
                      Raise dispute
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ))}
      </Card>

      <Modal open={!!disputeModal} onClose={() => setDisputeModal(null)} title="Raise a dispute" description={disputeModal ? `Regarding: ${disputeModal.label}` : undefined}>
        <form
          onSubmit={handleSubmit((values) => {
            if (disputeModal) raiseDispute({ workerId: user!.id, relatedEntryId: disputeModal.id, description: values.description });
            setDisputeModal(null);
            reset();
          })}
          className="space-y-4"
        >
          <FormField label="What's wrong with this entry?" htmlFor="description">
            <textarea id="description" rows={4} className="input" placeholder="Explain in your own words…" {...register('description', { required: true, minLength: 5 })} />
          </FormField>
          <p className="text-xs text-ink-400">Your supervisor and admin will see this. The original entry stays visible and unchanged.</p>
          <div className="flex justify-end gap-2 pt-1">
            <Button type="button" variant="secondary" onClick={() => setDisputeModal(null)}>
              Cancel
            </Button>
            <Button type="submit">Submit dispute</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
