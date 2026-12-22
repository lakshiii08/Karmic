// Boundary conversion between the backend's wire format (snake_case,
// string-encoded Decimal) and the frontend's domain types (camelCase,
// numeric) in src/types/index.ts. Pages/components only ever see the
// frontend shapes — nothing downstream of AppDataContext/AuthContext needs
// to know the API uses strings for money or snake_case for field names.

import type {
  User, Site, WagePolicy, AttendanceEvent, PieceRateEntry, OvertimeEntry,
  Advance, Deduction, Payment, WageStatement, Dispute, LedgerEntry, ConflictPair,
  LedgerEntityType,
} from '../types';
import type {
  UserResponseWire, SiteResponseWire, WagePolicyResponseWire, AttendanceEventResponseWire,
  PieceRateEntryResponseWire, OvertimeEntryResponseWire, AdvanceResponseWire, DeductionResponseWire,
  PaymentResponseWire, WageStatementResponseWire, DisputeResponseWire, LedgerEntryResponseWire,
  ConflictItemResponseWire,
} from './api/wireTypes';
import { asUtcInstant, dateKeyOfTimestamp } from '../utils/dates';

const AVATAR_PALETTE = ['#1c7052', '#dd6202', '#2563a8', '#94350c', '#175943', '#c0372b', '#7a2d0e'];

/** Deterministic color from a user id — the backend has no "avatar color" concept, this is purely cosmetic. */
export function colorForId(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

export function mapUser(wire: UserResponseWire): User {
  return {
    id: wire.id,
    name: wire.name,
    phone: wire.phone,
    role: wire.role,
    siteId: wire.site_id,
    active: wire.active,
    avatarColor: colorForId(wire.id),
    joinedOn: asUtcInstant(wire.created_at),
    // dailyRate/wageType are a per-SITE wage-policy concept on the real
    // backend, not a per-worker column — left undefined here; pages that
    // need a worker's effective rate should read the site's active WagePolicy.
  };
}

export function mapSite(wire: SiteResponseWire, workerCount: number): Site {
  return {
    id: wire.id,
    name: wire.name,
    location: wire.location,
    supervisorId: wire.supervisor_id ?? '',
    workerCount,
    status: 'active', // the backend has no site status column; every site returned is in use
    startedOn: asUtcInstant(wire.created_at),
  };
}

export function mapWagePolicy(wire: WagePolicyResponseWire): WagePolicy {
  return {
    id: wire.id,
    siteId: wire.site_id,
    wageType: wire.wage_type,
    baseRate: Number(wire.base_rate),
    overtimeMultiplier: Number(wire.overtime_multiplier),
    effectiveFrom: wire.effective_from,
    effectiveTo: wire.effective_to,
    createdBy: wire.created_by,
    taskType: wire.task_type ?? undefined,
  };
}

export function mapAttendanceEvent(wire: AttendanceEventResponseWire, acknowledgedDates: Set<string>): AttendanceEvent {
  return {
    id: wire.id,
    workerId: wire.worker_id,
    siteId: wire.site_id,
    recordedBy: wire.recorded_by,
    deviceId: wire.device_id ?? '',
    clientEventId: wire.client_event_id,
    eventType: wire.event_type,
    deviceTimestamp: wire.device_timestamp,
    serverReceivedAt: asUtcInstant(wire.server_received_at),
    syncStatus: 'synced',
    // The backend models acknowledgement as its own same-day 'ack' event
    // (never an edit of the original), so "acknowledged" is derived by
    // checking whether this worker has an 'ack' event on the same date.
    acknowledged: acknowledgedDates.has(dateKeyOfTimestamp(wire.device_timestamp)),
  };
}

export function mapPieceRateEntry(wire: PieceRateEntryResponseWire): PieceRateEntry {
  return {
    id: wire.id,
    workerId: wire.worker_id,
    recordedBy: wire.recorded_by,
    clientEventId: '', // not returned by PieceRateEntryResponse; not needed for display
    taskType: wire.task_type,
    quantity: Number(wire.quantity),
    rateSnapshot: Number(wire.rate_snapshot),
    workDate: wire.work_date,
    verifiedBy: wire.verified_by,
    syncStatus: 'synced',
  };
}

export function mapOvertimeEntry(wire: OvertimeEntryResponseWire): OvertimeEntry {
  return {
    id: wire.id,
    workerId: wire.worker_id,
    clientEventId: '',
    hours: Number(wire.hours),
    workDate: wire.work_date,
    approvedBy: wire.approved_by,
    syncStatus: 'synced',
  };
}

export function mapAdvance(wire: AdvanceResponseWire, recoveredSoFar: number): Advance {
  const amount = Number(wire.amount);
  return {
    id: wire.id,
    workerId: wire.worker_id,
    approvedBy: wire.approved_by,
    clientEventId: '',
    amount,
    outstandingBalance: Math.max(0, Math.round((amount - recoveredSoFar) * 100) / 100),
    reason: wire.reason,
    givenOn: wire.given_on,
  };
}

export function mapDeduction(wire: DeductionResponseWire): Deduction {
  return {
    id: wire.id,
    workerId: wire.worker_id,
    linkedAdvanceId: wire.linked_advance_id,
    clientEventId: '',
    amount: Number(wire.amount),
    reason: wire.reason,
    appliedOn: wire.applied_on,
  };
}

export function mapPayment(wire: PaymentResponseWire): Payment {
  return {
    id: wire.id,
    workerId: wire.worker_id,
    clientEventId: '',
    amount: Number(wire.amount),
    periodStart: wire.period_start,
    periodEnd: wire.period_end,
    method: wire.method,
    status: wire.status as Payment['status'],
    paidAt: asUtcInstant(wire.paid_at),
  };
}

export function mapWageStatement(wire: WageStatementResponseWire): WageStatement {
  return {
    id: wire.id,
    workerId: wire.worker_id,
    periodStart: wire.period_start,
    periodEnd: wire.period_end,
    daysPresent: wire.days_present,
    daysAbsent: wire.days_absent,
    gross: Number(wire.gross),
    overtimePay: Number(wire.overtime_pay),
    pieceRatePay: Number(wire.piece_rate_pay),
    advancesRecovered: Number(wire.advances_recovered),
    deductionsTotal: Number(wire.deductions_total),
    net: Number(wire.net),
    generatedAt: asUtcInstant(wire.generated_at),
    policySnapshotRef: wire.policy_snapshot_ref ?? '',
  };
}

export function mapDispute(wire: DisputeResponseWire): Dispute {
  return {
    id: wire.id,
    workerId: wire.worker_id,
    relatedEntryId: wire.related_entry_id,
    description: wire.description,
    status: wire.status,
    resolvedBy: wire.resolved_by,
    resolutionNotes: wire.resolution_notes,
    raisedAt: asUtcInstant(wire.raised_at),
    resolvedAt: asUtcInstant(wire.resolved_at),
  };
}

const KNOWN_ENTITY_TYPES: LedgerEntityType[] = [
  'attendance', 'piece_rate', 'overtime', 'advance', 'deduction', 'payment',
  'worker', 'site', 'wage_statement', 'sync', 'policy_change', 'dispute', 'dispute_resolution', 'conflict_resolution',
];

function asEntityType(value: string): LedgerEntityType {
  return (KNOWN_ENTITY_TYPES as string[]).includes(value) ? (value as LedgerEntityType) : 'sync';
}

export function mapLedgerEntry(wire: LedgerEntryResponseWire): LedgerEntry {
  return {
    seq: wire.seq,
    id: wire.id,
    entityType: asEntityType(wire.entity_type),
    entityId: wire.entity_id,
    eventType: wire.event_type,
    payloadSummary: Object.entries(wire.payload).map(([k, v]) => `${k}=${v}`).join(';'),
    prevHash: wire.prev_hash,
    thisHash: wire.this_hash,
    serverSignature: wire.server_signature,
    signedBy: wire.signed_by,
    deviceId: wire.device_id,
    clientEventId: wire.client_event_id,
    createdAt: asUtcInstant(wire.created_at),
  };
}

export function mapConflict(wire: ConflictItemResponseWire): ConflictPair {
  const payload = wire.payload;
  const original = wire.conflicting_entry;
  return {
    id: wire.id,
    entityKind: (wire.entity_type as ConflictPair['entityKind']) ?? 'attendance',
    workerId: String(payload.worker_id ?? ''),
    workDate: String(payload.work_date ?? payload.device_timestamp ?? ''),
    eventA: original
      ? {
          id: original.id,
          recordedBy: original.device_id ?? 'unknown device',
          deviceId: original.device_id ?? '',
          value: String(original.payload.event_type ?? JSON.stringify(original.payload)),
          timestamp: asUtcInstant(original.created_at),
        }
      : { id: 'unknown', recordedBy: 'unknown', deviceId: '', value: 'original event not found', timestamp: asUtcInstant(wire.created_at) },
    eventB: {
      id: wire.client_event_id,
      recordedBy: wire.device_id,
      deviceId: wire.device_id,
      value: String(payload.event_type ?? JSON.stringify(payload)),
      timestamp: asUtcInstant(wire.created_at),
    },
    status: wire.status === 'resolved' ? 'resolved' : 'open',
    resolution: wire.resolution
      ? {
          chosenEventId: wire.resolution === 'apply_new' ? wire.client_event_id : (original?.id ?? ''),
          resolvedBy: wire.resolved_by ?? '',
          resolvedAt: asUtcInstant(wire.resolved_at) ?? '',
          notes: wire.resolution_notes ?? '',
        }
      : undefined,
  };
}
