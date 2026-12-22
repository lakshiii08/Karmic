import { api } from '../apiClient';
import type { AttendanceEventResponseWire, PieceRateEntryResponseWire, OvertimeEntryResponseWire } from './wireTypes';

export interface AttendanceEventCreateWire {
  worker_id: string;
  site_id: string;
  event_type: string;
  device_timestamp: string;
  client_event_id: string;
  device_id?: string | null;
}

export function createAttendanceEvent(data: AttendanceEventCreateWire) {
  return api.post<AttendanceEventResponseWire>('/worklog/attendance', data);
}

export function getAttendanceHistory(workerId: string, skip = 0, limit = 100) {
  return api.get<AttendanceEventResponseWire[]>(`/worklog/attendance/${workerId}`, { query: { skip, limit } });
}

export interface PieceRateEntryCreateWire {
  worker_id: string;
  task_type: string;
  quantity: string;
  rate_snapshot: string;
  work_date: string;
  client_event_id: string;
}

export function createPieceRateEntry(data: PieceRateEntryCreateWire) {
  return api.post<PieceRateEntryResponseWire>('/worklog/piece-rate', data);
}

export function getPieceRateHistory(workerId: string, skip = 0, limit = 100) {
  return api.get<PieceRateEntryResponseWire[]>(`/worklog/piece-rate/${workerId}`, { query: { skip, limit } });
}

export interface OvertimeEntryCreateWire {
  worker_id: string;
  hours: string;
  work_date: string;
  client_event_id: string;
}

export function createOvertimeEntry(data: OvertimeEntryCreateWire) {
  return api.post<OvertimeEntryResponseWire>('/worklog/overtime', data);
}

export function getOvertimeHistory(workerId: string, skip = 0, limit = 100) {
  return api.get<OvertimeEntryResponseWire[]>(`/worklog/overtime/${workerId}`, { query: { skip, limit } });
}
