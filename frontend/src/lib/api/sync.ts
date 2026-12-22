import { api } from '../apiClient';
import type { SyncEventPayloadWire, SyncPushResponseWire, SyncPullResponseWire, ConflictItemResponseWire } from './wireTypes';

export function pushSync(deviceId: string, events: SyncEventPayloadWire[]) {
  return api.post<SyncPushResponseWire>('/sync/push', { device_id: deviceId, events });
}

export function pullSync(sinceSeq: number, limit = 100) {
  return api.get<SyncPullResponseWire>('/sync/pull', { query: { since_seq: sinceSeq, limit } });
}

export function listConflicts() {
  return api.get<ConflictItemResponseWire[]>('/sync/conflicts');
}

export function resolveConflict(outboxId: string, decision: 'keep_existing' | 'apply_new', resolutionNotes: string) {
  return api.post<{ outbox_id: string; decision: string }>(`/sync/conflicts/${outboxId}/resolve`, {
    decision,
    resolution_notes: resolutionNotes,
  });
}
