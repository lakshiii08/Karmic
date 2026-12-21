import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { GitPullRequestArrow, Smartphone, CheckCircle2 } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card from '../../components/common/Card';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import Tabs from '../../components/common/Tabs';
import Modal from '../../components/common/Modal';
import FormField from '../../components/forms/FormField';
import EmptyState from '../../components/common/EmptyState';
import { useAppData } from '../../contexts/AppDataContext';
import { formatDateTime } from '../../utils/formatters';
import type { ConflictPair } from '../../types';

export default function ConflictQueue() {
  const { conflicts, workers, resolveConflict } = useAppData();
  const [tab, setTab] = useState<'open' | 'resolved'>('open');
  const [active, setActive] = useState<ConflictPair | null>(null);
  const [chosen, setChosen] = useState<string>('');

  const { register, handleSubmit, reset } = useForm<{ notes: string }>();

  const openConflicts = conflicts.filter((c) => c.status === 'open');
  const resolvedConflicts = conflicts.filter((c) => c.status === 'resolved');
  const list = tab === 'open' ? openConflicts : resolvedConflicts;

  const openResolveModal = (c: ConflictPair) => {
    setActive(c);
    setChosen(c.eventA.id);
    reset({ notes: '' });
  };

  const nameOf = (id: string) => workers.find((w) => w.id === id)?.name ?? 'Unknown worker';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Conflict Resolution Queue"
        description="When two offline devices disagree about the same fact, both versions are kept — nothing is silently chosen. An admin decision becomes a new, signed event referencing both originals."
      />

      <Tabs
        items={[
          { key: 'open', label: 'Open', count: openConflicts.length },
          { key: 'resolved', label: 'Resolved', count: resolvedConflicts.length },
        ]}
        active={tab}
        onChange={(k) => setTab(k as typeof tab)}
      />

      {list.length === 0 ? (
        <Card>
          <EmptyState icon={<GitPullRequestArrow size={24} />} title={`No ${tab} conflicts`} description={tab === 'open' ? 'All synced events currently agree with each other.' : 'Nothing has been resolved yet.'} />
        </Card>
      ) : (
        <div className="space-y-4">
          {list.map((c) => (
            <Card key={c.id}>
              <div className="flex items-start justify-between gap-3 mb-4">
                <div>
                  <p className="text-sm font-semibold text-ink-900">{nameOf(c.workerId)}</p>
                  <p className="text-xs text-ink-400 capitalize">
                    {c.entityKind.replace('_', ' ')} conflict · {formatDateTime(c.workDate)}
                  </p>
                </div>
                <Badge tone={c.status === 'open' ? 'warning' : 'success'}>{c.status === 'open' ? 'Needs resolution' : 'Resolved'}</Badge>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                {[c.eventA, c.eventB].map((ev, idx) => (
                  <div
                    key={ev.id}
                    className={`rounded-xl border p-3.5 ${
                      c.resolution?.chosenEventId === ev.id ? 'border-karmic-300 bg-karmic-50/60' : 'border-ink-150 bg-ink-50/50'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-medium text-ink-500">Version {idx === 0 ? 'A' : 'B'}</span>
                      {c.resolution?.chosenEventId === ev.id && (
                        <Badge tone="success" icon={<CheckCircle2 size={11} />}>
                          Chosen
                        </Badge>
                      )}
                    </div>
                    <p className="text-sm font-medium text-ink-800">{ev.value}</p>
                    <p className="flex items-center gap-1.5 text-xs text-ink-400 mt-2">
                      <Smartphone size={11} /> {ev.deviceId} · recorded by {nameOf(ev.recordedBy) === 'Unknown worker' ? ev.recordedBy : nameOf(ev.recordedBy)}
                    </p>
                    <p className="text-xs text-ink-400 mt-0.5">{formatDateTime(ev.timestamp)}</p>
                  </div>
                ))}
              </div>

              {c.resolution ? (
                <div className="mt-4 rounded-lg bg-ink-50 px-3.5 py-3 text-sm text-ink-600">
                  <span className="font-medium text-ink-700">Resolution note: </span>
                  {c.resolution.notes}
                </div>
              ) : (
                <div className="mt-4 flex justify-end">
                  <Button size="sm" onClick={() => openResolveModal(c)}>
                    Resolve conflict
                  </Button>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}

      <Modal
        open={!!active}
        onClose={() => setActive(null)}
        title="Resolve conflict"
        description="Choose which version is authoritative. Both original events stay in the ledger regardless."
      >
        {active && (
          <form
            onSubmit={handleSubmit((values) => {
              resolveConflict(active.id, chosen, 'u-adm-1', values.notes);
              setActive(null);
            })}
            className="space-y-4"
          >
            <div className="grid grid-cols-2 gap-3">
              {[active.eventA, active.eventB].map((ev) => (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => setChosen(ev.id)}
                  className={`rounded-xl border p-3 text-left transition-colors ${
                    chosen === ev.id ? 'border-karmic-500 bg-karmic-50' : 'border-ink-200 hover:border-ink-300'
                  }`}
                >
                  <p className="text-sm font-medium text-ink-800">{ev.value}</p>
                  <p className="text-xs text-ink-400 mt-1">{ev.deviceId}</p>
                </button>
              ))}
            </div>
            <FormField label="Resolution notes" htmlFor="notes">
              <textarea
                id="notes"
                rows={3}
                className="input"
                placeholder="Explain why this version is authoritative…"
                {...register('notes', { required: true, minLength: 3 })}
              />
            </FormField>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setActive(null)}>
                Cancel
              </Button>
              <Button type="submit">Confirm resolution</Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
