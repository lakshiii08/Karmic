import { useState } from 'react';
import { Wallet, TrendingUp } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader';
import Card, { CardHeader } from '../../components/common/Card';
import StatCard from '../../components/common/StatCard';
import Select from '../../components/forms/Select';
import DistributionPieChart from '../../components/charts/DistributionPieChart';
import EmptyState from '../../components/common/EmptyState';
import { useAuth } from '../../contexts/AuthContext';
import { useAppData } from '../../contexts/AppDataContext';
import { formatCurrency, formatDate } from '../../utils/formatters';

export default function EarningsPage() {
  const { user } = useAuth();
  const { wageStatements } = useAppData();
  const myStatements = wageStatements.filter((s) => s.workerId === user?.id).sort((a, b) => (a.periodStart < b.periodStart ? 1 : -1));
  const [selectedId, setSelectedId] = useState(myStatements[0]?.id ?? '');
  const statement = myStatements.find((s) => s.id === selectedId) ?? myStatements[0];

  if (!statement) {
    return (
      <div className="space-y-6">
        <PageHeader title="Earnings" description="Your wage statements will appear here once generated." />
        <Card>
          <EmptyState icon={<Wallet size={22} />} title="No wage statement yet" />
        </Card>
      </div>
    );
  }

  const grossTotal = statement.gross + statement.overtimePay + statement.pieceRatePay;
  const totalDeducted = statement.advancesRecovered + statement.deductionsTotal;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Earnings"
        description="See exactly how your net pay is calculated — gross earnings, deductions, and what you take home."
        action={
          <Select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} className="w-56">
            {myStatements.map((s) => (
              <option key={s.id} value={s.id}>
                {formatDate(s.periodStart)} – {formatDate(s.periodEnd)}
              </option>
            ))}
          </Select>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Gross earnings" value={formatCurrency(grossTotal)} icon={<TrendingUp size={18} />} />
        <StatCard label="Total deductions" value={formatCurrency(totalDeducted)} icon={<Wallet size={18} />} tone="danger" />
        <StatCard label="Net pay" value={formatCurrency(statement.net)} icon={<Wallet size={18} />} tone="wage" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Wage statement" subtitle={`${formatDate(statement.periodStart)} – ${formatDate(statement.periodEnd)}`} />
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
          <DistributionPieChart
            data={[
              { label: 'Base pay', value: statement.gross, color: '#1c7052' },
              { label: 'Overtime', value: statement.overtimePay, color: '#f98307' },
              { label: 'Piece-rate', value: statement.pieceRatePay, color: '#2563a8' },
            ]}
            valueFormatter={(v) => formatCurrency(v)}
          />
        </Card>
      </div>
    </div>
  );
}

function Row({ label, value, bold, negative, highlight, plain }: { label: string; value: string; bold?: boolean; negative?: boolean; highlight?: boolean; plain?: boolean }) {
  return (
    <div className={`flex items-center justify-between py-3 ${highlight ? 'bg-karmic-50 -mx-5 px-5 rounded-lg' : ''}`}>
      <dt className="text-ink-500">{label}</dt>
      <dd className={`tabular-nums ${bold ? 'font-semibold text-ink-900' : negative ? 'text-danger' : plain ? 'text-ink-700' : 'text-ink-700'}`}>
        {value}
      </dd>
    </div>
  );
}
