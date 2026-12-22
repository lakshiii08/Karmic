import { api } from '../apiClient';
import type { DisputeResponseWire } from './wireTypes';

export function createDispute(data: { related_entry_id: string; description: string }) {
  return api.post<DisputeResponseWire>('/disputes', data);
}

export function listDisputes(params?: { status?: string; worker_id?: string }) {
  return api.get<DisputeResponseWire[]>('/disputes', { query: params });
}

export function updateDispute(id: string, data: { status: string; resolution_notes?: string | null }) {
  return api.patch<DisputeResponseWire>(`/disputes/${id}`, data);
}
