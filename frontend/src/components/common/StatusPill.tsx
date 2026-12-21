import React from 'react';
import { CheckCircle2, Clock, AlertTriangle, GitPullRequestArrow } from 'lucide-react';
import Badge from './Badge';
import type { SyncStatus } from '../../types';

export function SyncStatusPill({ status }: { status: SyncStatus }) {
  switch (status) {
    case 'synced':
      return (
        <Badge tone="success" icon={<CheckCircle2 size={12} />}>
          Synced
        </Badge>
      );
    case 'pending':
      return (
        <Badge tone="warning" icon={<Clock size={12} />}>
          Pending sync
        </Badge>
      );
    case 'failed':
      return (
        <Badge tone="danger" icon={<AlertTriangle size={12} />}>
          Failed
        </Badge>
      );
    case 'conflict':
      return (
        <Badge tone="info" icon={<GitPullRequestArrow size={12} />}>
          Conflict
        </Badge>
      );
    default:
      return null;
  }
}

export function AttendancePill({ eventType }: { eventType: string }) {
  const map: Record<string, { label: string; tone: Parameters<typeof Badge>[0]['tone'] }> = {
    check_in: { label: 'Present', tone: 'success' },
    check_out: { label: 'Checked out', tone: 'neutral' },
    absent: { label: 'Absent', tone: 'danger' },
    half_day: { label: 'Half day', tone: 'warning' },
    leave: { label: 'On leave', tone: 'info' },
    ack: { label: 'Acknowledged', tone: 'success' },
  };
  const entry = map[eventType] ?? { label: eventType, tone: 'neutral' as const };
  return <Badge tone={entry.tone}>{entry.label}</Badge>;
}
