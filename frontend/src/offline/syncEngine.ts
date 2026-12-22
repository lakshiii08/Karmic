// Real synchronization orchestration. Pushes the local Dexie outbox to the
// backend and pulls missing ledger entries after a successful connection.

import { db, logSync, updateOutboxStatus, removeOutboxItem } from './db';
import type { OutboxItem } from '../types';
import * as syncApi from '../lib/api/sync';
import { ensureDeviceRegistered } from '../lib/device';
import { ApiError } from '../lib/apiClient';

export interface SyncRunResult {
  attempted: number;
  synced: string[];
  failed: string[];
  conflicts: string[];
}

function cursorKey(userId: string): string {
  return `karmic.sync.lastSeq.${userId}`;
}

function getLastSeq(userId: string): number {
  return Number(localStorage.getItem(cursorKey(userId)) ?? '0') || 0;
}

function setLastSeq(userId: string, seq: number): void {
  localStorage.setItem(cursorKey(userId), String(seq));
}

/** Pulls every ledger entry this authenticated user is authorized to see. */
export async function pullLatest(userId: string): Promise<number> {
  let sinceSeq = getLastSeq(userId);
  let pulled = 0;
  // eslint-disable-next-line no-constant-condition
  while (true) {
    const page = await syncApi.pullSync(sinceSeq, 100);
    pulled += page.entries.length;
    sinceSeq = page.last_seq;
    setLastSeq(userId, sinceSeq);
    if (!page.has_more) break;
  }
  return pulled;
}

/** Push pending events with the current user's registered device identity. */
export async function runSync(userId: string, onItemSettled?: (item: OutboxItem) => void): Promise<SyncRunResult> {
  await logSync('Sync started', 'started');

  const synced: string[] = [];
  const failed: string[] = [];
  const conflictIds: string[] = [];

  let deviceId: string;
  try {
    // Re-registering is intentionally idempotent and repairs stale IDs after
    // a development DB reset or a cleared server device table.
    deviceId = await ensureDeviceRegistered(userId);
  } catch (err) {
    await logSync(`Could not register this device: ${err instanceof Error ? err.message : 'unknown error'}`, 'failed');
    return { attempted: 0, synced, failed, conflicts: conflictIds };
  }

  const pending = await db.outbox.where('status').anyOf(['pending', 'failed']).toArray();
  const syncable = pending.filter((item): item is OutboxItem & { entityType: 'attendance' | 'piece_rate' | 'overtime' } =>
    item.entityType === 'attendance' || item.entityType === 'piece_rate' || item.entityType === 'overtime',
  );
  const unsupported = pending.filter(
    (item) => item.entityType !== 'attendance' && item.entityType !== 'piece_rate' && item.entityType !== 'overtime',
  );

  for (const item of unsupported) {
    failed.push(item.id);
    await updateOutboxStatus(item.id, 'failed');
    await logSync(`Unsupported offline event type: ${item.entityType}`, 'failed');
    onItemSettled?.({ ...item, status: 'failed' });
  }

  if (syncable.length > 0) {
    try {
      const response = await syncApi.pushSync(
        deviceId,
        syncable.map((item) => ({
          client_event_id: item.clientEventId,
          entity_type: item.entityType,
          payload: item.payload,
          original_event_at: typeof item.payload.device_timestamp === 'string' ? item.payload.device_timestamp : undefined,
          client_submitted_at: item.createdAt,
        })),
      );

      for (let i = 0; i < syncable.length; i++) {
        const item = syncable[i];
        const result = response.results[i];
        await new Promise((resolve) => setTimeout(resolve, 120));

        if (result.status === 'applied' || result.status === 'duplicate') {
          synced.push(item.id);
          await removeOutboxItem(item.id);
          await logSync(`Synced: ${item.summary}`, 'synced');
          onItemSettled?.({ ...item, status: 'synced' });
        } else if (result.status === 'conflict') {
          conflictIds.push(item.id);
          await updateOutboxStatus(item.id, 'conflict');
          await logSync(`Conflict: ${item.summary} — queued for admin resolution`, 'conflict');
          onItemSettled?.({ ...item, status: 'conflict' });
        } else {
          failed.push(item.id);
          await updateOutboxStatus(item.id, 'failed');
          await logSync(`Failed to sync: ${item.summary}${result.message ? ` (${result.message})` : ''}`, 'failed');
          onItemSettled?.({ ...item, status: 'failed' });
        }
      }
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'Unknown error';
      for (const item of syncable) {
        failed.push(item.id);
        await updateOutboxStatus(item.id, 'failed');
      }
      await logSync(`Sync batch failed: ${message}`, 'failed');
    }
  }

  try {
    await pullLatest(userId);
  } catch {
    // The source-of-truth writes above remain safe even if a pull is delayed.
  }

  await logSync(
    `Sync finished — ${synced.length} synced, ${conflictIds.length} conflict(s), ${failed.length} failed`,
    'started',
  );
  return { attempted: pending.length, synced, failed, conflicts: conflictIds };
}
