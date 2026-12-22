import { api } from '../apiClient';
import type { AdvanceResponseWire, DeductionResponseWire, PaymentResponseWire, WageStatementResponseWire } from './wireTypes';

export interface AdvanceCreateWire {
  worker_id: string;
  amount: string;
  reason: string;
  given_on: string;
  client_event_id: string;
}

export function createAdvance(data: AdvanceCreateWire) {
  return api.post<AdvanceResponseWire>('/wages/advances', data);
}

export interface DeductionCreateWire {
  worker_id: string;
  linked_advance_id?: string | null;
  amount: string;
  reason: string;
  applied_on: string;
  client_event_id: string;
}

export function createDeduction(data: DeductionCreateWire) {
  return api.post<DeductionResponseWire>('/wages/deductions', data);
}

export interface PaymentCreateWire {
  worker_id: string;
  amount: string;
  period_start: string;
  period_end: string;
  method: string;
  client_event_id: string;
}

export function createPayment(data: PaymentCreateWire) {
  return api.post<PaymentResponseWire>('/wages/payments', data);
}

export function listAdvances(params?: { worker_id?: string }) {
  return api.get<AdvanceResponseWire[]>('/wages/advances', { query: { ...params, limit: 100 } });
}

export function listDeductions(params?: { worker_id?: string }) {
  return api.get<DeductionResponseWire[]>('/wages/deductions', { query: { ...params, limit: 100 } });
}

export function listPayments(params?: { worker_id?: string }) {
  return api.get<PaymentResponseWire[]>('/wages/payments', { query: { ...params, limit: 100 } });
}

export function getWageStatement(workerId: string, periodStart: string, periodEnd: string) {
  return api.get<WageStatementResponseWire>(`/wages/${workerId}/statement`, {
    query: { period_start: periodStart, period_end: periodEnd },
  });
}
