// Local-first storage for KARMIC's frontend demo, via Dexie (design.md §2, §6).
// This is real IndexedDB persistence in the browser — it survives reloads —
// but it is a FRONTEND-ONLY simulation of SyncBridge. Nothing here ever
// reaches a server; "sync" below means "move from the local outbox into the
// local mock in-memory store," clearly distinct from a real backend sync.

import Dexie, { type Table } from 'dexie';
import type { OutboxItem, SyncStatus } from '../types';

export interface SyncLogRow {
  id?: number;
  message: string;
  status: SyncStatus | 'started';
  timestamp: string;
}

class KarmicDexie extends Dexie {
  outbox!: Table<OutboxItem, string>;
  syncLog!: Table<SyncLogRow, number>;

  constructor() {
    super('karmic-offline-db');
    this.version(1).stores({
      outbox: 'id, clientEventId, entityType, status, createdAt',
      syncLog: '++id, timestamp',
    });
  }
}

export const db = new KarmicDexie();

export async function seedOutboxIfEmpty(seed: OutboxItem[]): Promise<void> {
  const count = await db.outbox.count();
  if (count === 0) {
    await db.outbox.bulkAdd(seed);
  }
}

export async function getOutbox(): Promise<OutboxItem[]> {
  return db.outbox.orderBy('createdAt').reverse().toArray();
}

export async function addOutboxItem(item: OutboxItem): Promise<void> {
  await db.outbox.put(item);
}

export async function updateOutboxStatus(id: string, status: SyncStatus): Promise<void> {
  await db.outbox.update(id, { status });
}

export async function removeOutboxItem(id: string): Promise<void> {
  await db.outbox.delete(id);
}

export async function clearSyncedOutboxItems(): Promise<void> {
  const synced = await db.outbox.where('status').equals('synced').toArray();
  await db.outbox.bulkDelete(synced.map((s) => s.id));
}

export async function logSync(message: string, status: SyncLogRow['status']): Promise<void> {
  await db.syncLog.add({ message, status, timestamp: new Date().toISOString() });
}

export async function getRecentSyncLog(limit = 20): Promise<SyncLogRow[]> {
  return db.syncLog.orderBy('id').reverse().limit(limit).toArray();
}
