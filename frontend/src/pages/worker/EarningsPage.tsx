import { useMemo, useState } from 'react';
import { AlertTriangle, Info, Loader2, MinusCircle, RefreshCw, TrendingUp, Wallet } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card, { CardHeader } from '../../components/common/Card';
import StatCard from '../../components/common/StatCard';
import Badge from '../../components/common/Badge';
import Button from '../../components/common/Button';
import Select from '../../components/forms/Select';
import DistributionPieChart from '../../components/charts/DistributionPieChart';
import { useAuth } from '../../contexts/AuthContext';
import { useAppData } from '../../contexts/AppDataContext';
import { useWageStatement } from '../../hooks/useWageStatement';
import { recentMonthPeriods, todayKey } from '../../utils/dates';
import { formatCurrency, formatDate } from '../../utils/formatters';

export default function EarningsPage() {
  const { user } = useAuth();
  const { deductions } = useAppData();

  // Pay periods are calendar months in the viewer's local date: the current
  // month runs from the 1st through TODAY, so today's attendance and any
  // deduction recorded today are already included.
  const today = todayKey();
  const periods = useMemo(() => recentMonthPeriods(6, today), [today]);
  const [periodKey, setPeriodKey] = useState(periods[0].key);
  const period = periods.find((p) => p.key === periodKey) ?? periods[0];

  const { statement, isLoading, isRefreshing, error, fetchedAt, refresh } = useWageStatement(user?.id, period.start, period.end);

  // The individual deductions behind the totals, so the worker can check that
  // every one recorded in this period is reflected in the statement.
  const periodDeductions = useMemo(
    () =>
      deductions
        .filter((d) => d.workerId === user?.id && d.appliedOn >= period.start && d.appliedOn <= period.end)
        .sort((a, b) => (a.appliedOn < b.appliedOn ? 1 : -1)),
    [deductions, user?.id, period.start, period.end],
  );

  const grossTotal = statement ? statement.gross + statement.overtimePay + statement.pieceRatePay : 0;
  const totalDeducted = statement ? statement.advancesRecovered + statement.deductionsTotal : 0;
  const nothingRecorded =
    !!statement &&
    statement.daysPresent === 0 &&
    statement.daysAbsent === 0 &&
    grossTotal === 0 &&
    totalDeducted === 0;
  const missingDailyPolicy = !!statement && statement.daysPresent > 0 && statement.gross === 0 && !statement.policySnapshotRef;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Earnings"
        description="Your pay for the selected period, calculated by the server from recorded attendance, work, advances and deductions."
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="w-full sm:w-72">
          <label htmlFor="earnings-period" className="sr-only">
            Pay period
          </label>
          <Select id="earnings-period" value={period.key} onChange={(e) => setPeriodKey(e.target.value)}>
            {periods.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex items-center gap-3 text-xs text-ink-400" aria-live="polite">
          {isRefreshing ? (
            <span className="flex items-center gap-1.5">
              <Loader2 size={13} className="animate-spin" /> Updating…
            </span>
          ) : fetchedAt ? (
            <span>Updated {new Date(fetchedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span>
          ) : null}
          <button
            type="button"
            onClick={refresh}
            disabled={isLoading || isRefreshing}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-medium text-ink-500 hover:bg-ink-100 disabled:opacity-50"
          >
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </div>

      {isLoading && <EarningsSkeleton />}

      {!statement && !isLoading && error && (
        <Card>
          <div role="alert" className="flex flex-col items-center gap-3 py-8 text-center">
            <div className="rounded-full bg-red-50 p-3 text-red-600">
              <AlertTriangle size={22} />
            </div>
            <div>
              <p className="text-sm font-semibold text-ink-800">Couldn&apos;t load your earnings</p>
              <p className="mt-1 text-sm text-ink-500">{error}</p>
            </div>
            <Button variant="secondary" size="sm" icon={<RefreshCw size={14} />} onClick={refresh}>
              Try again
            </Button>
          </div>
        </Card>
      )}

      {statement && (
        <>
          {error && (
            <div role="alert" className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span>Couldn&apos;t refresh just now ({error}). Showing the last figures we received.</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
            <StatCard
              className="col-span-2 lg:order-last lg:col-span-1"
              label="Net pay"
              value={formatCurrency(statement.net)}
              icon={<Wallet size={18} />}
              tone="wage"
              subtext="Earnings minus deductions"
            />
            <StatCard label="Gross earnings" value={formatCurrency(grossTotal)} icon={<TrendingUp size={18} />} />
            <StatCard label="Total deductions" value={formatCurrency(totalDeducted)} icon={<MinusCircle size={18} />} tone="danger" />
          </div>

          {statement.net < 0 && (
            <div role="status" className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span>Deductions for this period are higher than your earnings, so the balance is negative.</span>
            </div>
          )}

          {missingDailyPolicy && (
            <div role="status" className="flex items-start gap-2 rounded-lg bg-blue-50 px-3 py-2.5 text-sm text-blue-800">
              <Info size={16} className="mt-0.5 shrink-0" />
              <span>
                You have attendance in this period, but no daily wage policy applies to your worksite yet, so base pay shows ₹0.
                Ask your admin to set one.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader
                title="Wage statement"
                subtitle={`${formatDate(statement.periodStart)} – ${formatDate(statement.periodEnd)}`}
              />
              {nothingRecorded && (
                <p className="mb-3 rounded-lg bg-ink-50 px-3 py-2 text-sm text-ink-500">
                  Nothing has been recorded for this period yet. This page updates as attendance and entries are added.
                </p>
              )}
              <dl className="divide-y divide-ink-100 text-sm">
                <Row label="Days present" value={String(statement.daysPresent)} plain />
                <Row label="Days absent" value={String(statement.daysAbsent)} plain />
                <Row label="Base / daily pay" value={formatCurrency(statement.gross)} />
                <Row label="Overtime pay" value={formatCurrency(statement.overtimePay)} />
                <Row label="Piece-rate pay" value={formatCurrency(statement.pieceRatePay)} />
                <Row label="Gross total" value={formatCurrency(grossTotal)} bold />
                <Row label="Advance recovery" value={`– ${formatCurrency(statement.advancesRecovered)}`} negative />
                <Row label="Other deductions" value={`– ${formatCurrency(statement.deductionsTotal)}`} negative />
                <Row label="Net payable" value={formatCurrency(statement.net)} bold highlight />
              </dl>
            </Card>

            <Card className="lg:col-span-2">
              <CardHeader title="Where it came from" />
              {grossTotal > 0 ? (
                <DistributionPieChart
                  data={[
                    { label: 'Base pay', value: statement.gross, color: '#1c7052' },
                    { label: 'Overtime', value: statement.overtimePay, color: '#f98307' },
                    { label: 'Piece-rate', value: statement.pieceRatePay, color: '#2563a8' },
                  ].filter((slice) => slice.value > 0)}
                  valueFormatter={(v) => formatCurrency(v)}
                />
              ) : (
                <p className="py-10 text-center text-sm text-ink-400">No earnings in this period yet.</p>
              )}
            </Card>
          </div>

          <Card>
            <CardHeader
              title="Deductions in this period"
              subtitle="Each one is subtracted from your net pay above. Raise a dispute from Payments & Advances if something looks wrong."
            />
            {periodDeductions.length === 0 ? (
              <p className="py-4 text-center text-sm text-ink-400">No deductions or advance recoveries in this period.</p>
            ) : (
              <ul className="divide-y divide-ink-100">
                {periodDeductions.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink-800">{d.reason}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink-400">
                        {formatDate(d.appliedOn)}
                        <Badge tone={d.linkedAdvanceId ? 'info' : 'neutral'}>
                          {d.linkedAdvanceId ? 'Advance recovery' : 'Deduction'}
                        </Badge>
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-medium tabular-nums text-danger">– {formatCurrency(d.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </>
      )}
    </div>
  );
}

function EarningsSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading earnings">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <div className="card col-span-2 h-24 animate-pulse bg-ink-100/60 lg:col-span-1" />
        <div className="card h-24 animate-pulse bg-ink-100/60" />
        <div className="card h-24 animate-pulse bg-ink-100/60" />
      </div>
      <div className="card h-72 animate-pulse bg-ink-100/60" />
    </div>
  );
}

function Row({ label, value, bold, negative, highlight, plain }: { label: string; value: string; bold?: boolean; negative?: boolean; highlight?: boolean; plain?: boolean }) {
  return (
    <div className={`flex items-center justify-between gap-3 py-3 ${highlight ? 'bg-karmic-50 -mx-5 px-5 rounded-lg' : ''}`}>
      <dt className="text-ink-500">{label}</dt>
      <dd className={`tabular-nums ${bold ? 'font-semibold text-ink-900' : negative ? 'text-danger' : plain ? 'text-ink-700' : 'text-ink-700'}`}>
        {value}
      </dd>
    </div>
  );
}
