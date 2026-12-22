import React from 'react';

interface StatCardProps {
  label: string;
  value: string;
  icon: React.ReactNode;
  tone?: 'karmic' | 'wage' | 'info' | 'danger';
  trend?: { value: string; positive: boolean };
  subtext?: string;
  /** Extra layout classes for the card itself, e.g. grid spans. */
  className?: string;
}

const TONE_BG: Record<NonNullable<StatCardProps['tone']>, string> = {
  karmic: 'bg-karmic-50 text-karmic-700',
  wage: 'bg-wage-100 text-wage-800',
  info: 'bg-blue-50 text-blue-700',
  danger: 'bg-red-50 text-red-700',
};

export default function StatCard({ label, value, icon, tone = 'karmic', trend, subtext, className = '' }: StatCardProps) {
  // `min-w-0` + `gap` + `shrink-0` keep the label, icon and amount from
  // colliding when a card is narrow (phones, or tablets where the sidebar
  // already takes 16rem). Padding and type scale up from `sm`.
  return (
    <div className={`card min-w-0 p-4 sm:p-5 flex flex-col gap-2 sm:gap-3 animate-fade-in ${className}`}>
      <div className="flex items-start justify-between gap-2">
        <span className="min-w-0 text-xs sm:text-sm font-medium leading-snug text-ink-500">{label}</span>
        <div className={`shrink-0 rounded-lg p-1.5 sm:p-2 ${TONE_BG[tone]}`}>{icon}</div>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="min-w-0 break-words text-xl sm:text-2xl font-semibold text-ink-900 tabular-nums">{value}</span>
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
