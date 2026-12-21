import React from 'react';

type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral' | 'karmic' | 'wage';

const TONE_CLASS: Record<Tone, string> = {
  success: 'bg-karmic-50 text-karmic-700 ring-1 ring-inset ring-karmic-200',
  warning: 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200',
  danger: 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-200',
  info: 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200',
  neutral: 'bg-ink-100 text-ink-600 ring-1 ring-inset ring-ink-200',
  karmic: 'bg-karmic-700 text-white',
  wage: 'bg-wage-100 text-wage-800 ring-1 ring-inset ring-wage-200',
};

export default function Badge({
  tone = 'neutral',
  children,
  icon,
}: {
  tone?: Tone;
  children: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <span className={`badge ${TONE_CLASS[tone]}`}>
      {icon}
      {children}
    </span>
  );
}
