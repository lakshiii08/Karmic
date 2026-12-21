// Mock synchronization orchestration (design.md §6 "SyncBridge").
// SIMULATED ONLY: this resolves items from the local Dexie outbox into the
// in-memory mock store that stands in for the server. No network request is
// made and no data leaves this browser. Real SyncBridge would push batches to
// POST /sync/push and interpret per-item duplicate/applied/conflict results.

import { db, logSync, updateOutboxStatus } from './db';
import type { OutboxItem } from '../types';

export interface SyncRunResult {
  attempted: number;
  synced: string[];
  failed: string[];
}

/**
 * "Syncs" every pending outbox item. A small deterministic rule simulates an
 * occasional failure (every item whose entityType is 'overtime' and was
 * already marked failed once stays failed until manually retried) so the UI
 * has something real to show for both synced and failed states.
 */
export async function runSync(onItemSettled?: (item: OutboxItem) => void): Promise<SyncRunResult> {
  await logSync('Sync started', 'started');
  const pending = await db.outbox.where('status').anyOf(['pending', 'failed']).toArray();
  const synced: string[] = [];
  const failed: string[] = [];

  for (const item of pending) {
    // simulate network latency per item
    await new Promise((resolve) => setTimeout(resolve, 180));

    const shouldFail = item.entityType === 'overtime' && item.status === 'failed';
    if (shouldFail) {
      failed.push(item.id);
      await updateOutboxStatus(item.id, 'failed');
      await logSync(`Failed to sync: ${item.summary}`, 'failed');
    } else {
      synced.push(item.id);
      await updateOutboxStatus(item.id, 'synced');
      await logSync(`Synced: ${item.summary}`, 'synced');
    }
    onItemSettled?.({ ...item, status: shouldFail ? 'failed' : 'synced' });
  }

  await logSync(`Sync finished — ${synced.length} synced, ${failed.length} failed`, 'started');
  return { attempted: pending.length, synced, failed };
}
