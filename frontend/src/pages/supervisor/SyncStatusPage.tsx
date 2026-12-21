import { RefreshCw, CheckCircle2, AlertTriangle, Clock, WifiOff } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card, { CardHeader } from '../../components/common/Card';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import EmptyState from '../../components/common/EmptyState';
import { useAppData } from '../../contexts/AppDataContext';
import { useOffline } from '../../contexts/OfflineContext';
import { formatDateTime } from '../../utils/formatters';

export default function SyncStatusPage() {
  const { outbox, isSyncing, syncNow, retryFailedItem } = useAppData();
  const { isOnline } = useOffline();

  const pending = outbox.filter((o) => o.status === 'pending');
  const failed = outbox.filter((o) => o.status === 'failed');
  const synced = outbox.filter((o) => o.status === 'synced');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Synchronization Status"
        description="Offline entries are saved to this device first (via IndexedDB) and queued here. Nothing leaves this browser until a sync is run — this is a simulated sync, not a live connection to a server."
        action={
          <Button onClick={syncNow} loading={isSyncing} icon={<RefreshCw size={16} />} disabled={!isOnline}>
            Sync now
          </Button>
        }
      />

      {!isOnline && (
        <Card className="flex items-center gap-3 bg-amber-50 border-amber-200">
          <WifiOff size={18} className="text-amber-600 shrink-0" />
          <p className="text-sm text-amber-800">You're offline. Reconnect (or turn off the offline simulation) before syncing.</p>
        </Card>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="flex items-center gap-3">
          <div className="rounded-lg bg-amber-50 text-amber-600 p-2.5">
            <Clock size={18} />
          </div>
          <div>
            <p className="text-xs text-ink-500">Pending</p>
            <p className="text-lg font-semibold text-ink-900">{pending.length}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3">
          <div className="rounded-lg bg-red-50 text-red-600 p-2.5">
            <AlertTriangle size={18} />
          </div>
          <div>
            <p className="text-xs text-ink-500">Failed</p>
            <p className="text-lg font-semibold text-ink-900">{failed.length}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3">
          <div className="rounded-lg bg-karmic-50 text-karmic-700 p-2.5">
            <CheckCircle2 size={18} />
          </div>
          <div>
            <p className="text-xs text-ink-500">Synced this session</p>
            <p className="text-lg font-semibold text-ink-900">{synced.length}</p>
          </div>
        </Card>
      </div>

      <Card padded={false}>
        <div className="p-5 pb-0">
          <CardHeader title="Local outbox" subtitle="Stored in this browser's IndexedDB via Dexie" />
        </div>
        {outbox.length === 0 ? (
          <EmptyState icon={<RefreshCw size={22} />} title="Outbox is empty" description="New offline entries will appear here." />
        ) : (
          <ul className="divide-y divide-ink-100">
            {outbox.map((item) => (
              <li key={item.id} className="flex items-center gap-3 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-ink-800 truncate">{item.summary}</p>
                  <p className="text-xs text-ink-400">{formatDateTime(item.createdAt)} · {item.deviceId}</p>
                </div>
                <Badge tone={item.status === 'synced' ? 'success' : item.status === 'failed' ? 'danger' : 'warning'}>
                  {item.status}
                </Badge>
                {item.status === 'failed' && (
                  <Button size="sm" variant="secondary" onClick={() => retryFailedItem(item.id)}>
                    Retry
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
