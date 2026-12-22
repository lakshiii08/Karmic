import { useState } from 'react';
import { Users } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card from '../../components/common/Card';
import SearchInput from '../../components/common/SearchInput';
import Avatar from '../../components/common/Avatar';
import Badge from '../../components/common/Badge';
import EmptyState from '../../components/common/EmptyState';
import { useAuth } from '../../contexts/AuthContext';
import { useAppData } from '../../contexts/AppDataContext';
import { formatCurrency, formatDate } from '../../utils/formatters';

export default function WorkerDirectory() {
  const { user } = useAuth();
  const { workers, sites } = useAppData();
  const [search, setSearch] = useState('');

  const mySiteIds = new Set(sites.filter((s) => s.supervisorId === user?.id).map((s) => s.id));
  const siteWorkers = workers.filter((w) => w.role === 'worker' && mySiteIds.has(w.siteId ?? '') && w.name.toLowerCase().includes(search.toLowerCase()));

  return (
    <div className="space-y-6">
      <PageHeader title="Worker Directory" description="Everyone currently assigned to your worksite(s)." />

      <div className="max-w-sm">
        <SearchInput value={search} onChange={setSearch} placeholder="Search workers…" />
      </div>

      {siteWorkers.length === 0 ? (
        <Card>
          <EmptyState icon={<Users size={24} />} title="No workers found" />
        </Card>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {siteWorkers.map((w) => (
            <Card key={w.id} hoverable>
              <div className="flex items-center gap-3 mb-3">
                <Avatar name={w.name} color={w.avatarColor} size={40} />
                <div className="min-w-0">
                  <p className="font-semibold text-ink-900 truncate">{w.name}</p>
                  <p className="text-xs text-ink-400">{w.phone}</p>
                </div>
              </div>
              <div className="flex items-center justify-between text-sm">
                <Badge tone={w.active ? 'success' : 'neutral'}>{w.active ? 'Active' : 'Deactivated'}</Badge>
                <span className="text-ink-500 capitalize">{w.wageType?.replace('_', ' ')}</span>
              </div>
              <div className="flex items-center justify-between mt-3 pt-3 border-t border-ink-100 text-xs text-ink-400">
                <span>Joined {formatDate(w.joinedOn)}</span>
                {w.wageType !== 'piece_rate' && <span>{formatCurrency(w.dailyRate ?? 0)}/day</span>}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
