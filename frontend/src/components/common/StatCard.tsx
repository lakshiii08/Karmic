import React from 'react';

interface StatCardProps {
  label: string;
  value: string;
  icon: React.ReactNode;
  tone?: 'karmic' | 'wage' | 'info' | 'danger';
  trend?: { value: string; positive: boolean };
  subtext?: string;
}

const TONE_BG: Record<NonNullable<StatCardProps['tone']>, string> = {
  karmic: 'bg-karmic-50 text-karmic-700',
  wage: 'bg-wage-100 text-wage-800',
  info: 'bg-blue-50 text-blue-700',
  danger: 'bg-red-50 text-red-700',
};

export default function StatCard({ label, value, icon, tone = 'karmic', trend, subtext }: StatCardProps) {
  return (
    <div className="card p-5 flex flex-col gap-3 animate-fade-in">
      <div className="flex items-start justify-between">
        <span className="text-sm font-medium text-ink-500">{label}</span>
        <div className={`rounded-lg p-2 ${TONE_BG[tone]}`}>{icon}</div>
      </div>
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-semibold text-ink-900 tabular-nums">{value}</span>
        {trend && (
          <span className={`text-xs font-medium ${trend.positive ? 'text-karmic-600' : 'text-danger'}`}>
            {trend.positive ? '+' : ''}
            {trend.value}
          </span>
        )}
      </div>
      {subtext && <p className="text-xs text-ink-400">{subtext}</p>}
    </div>
  );
}
