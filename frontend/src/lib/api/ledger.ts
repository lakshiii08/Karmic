import { api } from '../apiClient';
import type { LedgerEntryResponseWire, LedgerVerifyResponseWire } from './wireTypes';

export function getLedgerEntries(params?: { skip?: number; limit?: number; entity_type?: string; entity_id?: string }) {
  return api.get<LedgerEntryResponseWire[]>('/ledger/entries', { query: { ...params, limit: params?.limit ?? 100 } });
}

export function verifyLedger() {
  return api.get<LedgerVerifyResponseWire>('/ledger/verify');
}
