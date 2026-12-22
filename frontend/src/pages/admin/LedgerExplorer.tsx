import { useMemo, useState } from 'react';
import { ShieldCheck, ShieldAlert, Search, RefreshCw } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card, { CardHeader } from '../../components/common/Card';
import Button from '../../components/common/Button';
import Badge from '../../components/common/Badge';
import Select from '../../components/forms/Select';
import Pagination from '../../components/common/Pagination';
import EmptyState from '../../components/common/EmptyState';
import { usePagination } from '../../hooks/usePagination';
import { useAppData } from '../../contexts/AppDataContext';
import { verifyLedger } from '../../lib/api/ledger';
import { ApiError } from '../../lib/apiClient';
import { formatDateTime } from '../../utils/formatters';
import type { LedgerEntityType } from '../../types';

interface VerificationResult {
  valid: boolean;
  checkedCount: number;
  firstMismatchSeq: number | null;
  errorMessage: string | null;
}

const ENTITY_LABEL: Record<LedgerEntityType, string> = {
  attendance: 'Attendance',
  piece_rate: 'Piece-rate',
  overtime: 'Overtime',
  advance: 'Advance',
  deduction: 'Deduction',
  payment: 'Payment',
  worker: 'Worker management',
  site: 'Worksite',
  wage_statement: 'Wage calculation',
  sync: 'Synchronization',
  policy_change: 'Policy change',
  dispute: 'Dispute',
  dispute_resolution: 'Dispute resolution',
  conflict_resolution: 'Conflict resolution',
};

export default function LedgerExplorer() {
  const { ledgerEntries, reload } = useAppData();
  const [entityFilter, setEntityFilter] = useState<'all' | LedgerEntityType>('all');
  const [search, setSearch] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState<VerificationResult | null>(null);

  const filtered = useMemo(() => {
    return [...ledgerEntries]
      .sort((a, b) => b.seq - a.seq)
      .filter((e) => entityFilter === 'all' || e.entityType === entityFilter)
      .filter((e) => e.payloadSummary.toLowerCase().includes(search.toLowerCase()) || e.entityId.includes(search));
  }, [ledgerEntries, entityFilter, search]);

  const { page, pageCount, pageItems, setPage, totalItems, pageSize } = usePagination(filtered, 10);

  const runVerification = async () => {
    setVerifying(true);
    setResult(null);
    try {
      // Real call to GET /ledger/verify — the server recomputes the entire
      // SHA-256 hash chain server-side and reports the first mismatched seq, if any.
      const wire = await verifyLedger();
      setResult({
        valid: wire.is_valid,
        checkedCount: wire.total_entries,
        firstMismatchSeq: wire.first_mismatch_seq,
        errorMessage: wire.error_message,
      });
      // Fetch the current tail after verification, so a payment, wage
      // calculation, or sync entry created in another view is visible.
      reload();
    } catch (err) {
      setResult({
        valid: false,
        checkedCount: 0,
        firstMismatchSeq: null,
        errorMessage: err instanceof ApiError ? err.message : 'Could not reach the server to verify the ledger.',
      });
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="TrustLedger Explorer"
        description="Every mutating action is appended here as its own row, chained by hash to the one before it. Nothing is ever updated or deleted."
      />

      <Card>
        <CardHeader
          title="Ledger verification"
          subtitle="Recomputes the hash chain server-side and reports the first point of tampering, if any."
          action={
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={reload} icon={<RefreshCw size={15} />}>
                Refresh entries
              </Button>
              <Button onClick={runVerification} loading={verifying} icon={<ShieldCheck size={16} />}>
                Verify chain
              </Button>
            </div>
          }
        />
        {result && (
          <div
            className={`flex items-start gap-3 rounded-xl px-4 py-3.5 text-sm ${
              result.valid ? 'bg-karmic-50 text-karmic-800' : 'bg-red-50 text-red-700'
            }`}
          >
            {result.valid ? <ShieldCheck size={18} className="mt-0.5 shrink-0" /> : <ShieldAlert size={18} className="mt-0.5 shrink-0" />}
            <div>
              <p className="font-medium">
                {result.valid
                  ? `Chain verified — all ${result.checkedCount} entries are consistent.`
                  : `Tamper detected at sequence #${result.firstMismatchSeq}.`}
              </p>
              <p className="text-xs opacity-80 mt-0.5">
                {result.errorMessage
                  ? result.errorMessage
                  : result.valid
                    ? 'Every recomputed hash matches the stored hash and links correctly to the previous entry.'
                    : "This row's stored payload no longer matches what its hash was originally computed from — everything after this point should be investigated."}
              </p>
            </div>
          </div>
        )}
      </Card>

      <Card padded={false}>
        <div className="flex flex-col sm:flex-row gap-3 p-4 border-b border-ink-100">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by entity id or payload…"
              className="input pl-9"
            />
          </div>
          <Select value={entityFilter} onChange={(e) => setEntityFilter(e.target.value as typeof entityFilter)} className="sm:w-56">
            <option value="all">All entity types</option>
            {Object.entries(ENTITY_LABEL).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </Select>
        </div>

        {pageItems.length === 0 ? (
          <EmptyState icon={<ShieldCheck size={24} />} title="No matching ledger entries" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs font-medium text-ink-400 border-b border-ink-100">
                  <th className="px-4 py-3">Seq</th>
                  <th className="px-4 py-3">Type</th>
                  <th className="px-4 py-3">Payload</th>
                  <th className="px-4 py-3">Signed by</th>
                  <th className="px-4 py-3">Hash</th>
                  <th className="px-4 py-3">Recorded</th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((entry) => (
                  <tr key={entry.id} className={`border-b border-ink-50 last:border-0 hover:bg-ink-50/60 ${entry.tampered ? 'bg-red-50/40' : ''}`}>
                    <td className="px-4 py-3 font-mono text-xs text-ink-500">#{entry.seq}</td>
                    <td className="px-4 py-3">
                      <Badge tone="neutral">{ENTITY_LABEL[entry.entityType]}</Badge>
                    </td>
                    <td className="px-4 py-3 text-ink-600 max-w-xs truncate" title={entry.payloadSummary}>
                      {entry.payloadSummary}
                    </td>
                    <td className="px-4 py-3 text-ink-500">{entry.signedBy}</td>
                    <td className="px-4 py-3 font-mono text-xs text-ink-400">
                      {entry.thisHash}
                      {entry.tampered && (
                        <Badge tone="danger" icon={<ShieldAlert size={11} />}>
                          flagged
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-ink-500">{formatDateTime(entry.createdAt)}</td>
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
    </div>
  );
}
