// KARMIC — core domain types
// These mirror the entities in design.md §4 (Database schema). The frontend never
// computes wage numbers itself — all figures come from mock "already computed"
// data in src/data, standing in for the deterministic backend Wage Engine.

export type Role = 'worker' | 'supervisor' | 'admin';

export type SyncStatus = 'pending' | 'synced' | 'failed' | 'conflict';

/** Per-user notification preferences, shown and edited on the Settings page. */
export interface NotificationPreferences {
  attendanceUpdates: boolean;
  paymentUpdates: boolean;
  disputesAndConflicts: boolean;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  attendanceUpdates: true,
  paymentUpdates: true,
  disputesAndConflicts: true,
};

export interface User {
  id: string;
  name: string;
  phone: string;
  role: Role;
  siteId: string | null;
  active: boolean;
  avatarColor: string;
  dailyRate?: number;
  wageType?: WageType;
  joinedOn: string; // ISO date
  pin?: string; // mock only — never do this in a real backend
  language?: AssistLanguage; // Settings §: Hindi/English preference
  notificationPreferences?: NotificationPreferences;
}

/** Org-wide settings, admin-editable only (Settings page, admin section). */
export interface OrgSettings {
  orgName: string;
  supportContact: string;
  defaultLanguage: AssistLanguage;
}

export interface Site {
  id: string;
  name: string;
  location: string;
  supervisorId: string;
  workerCount: number;
  status: 'active' | 'paused';
  startedOn: string;
}

export type WageType = 'daily' | 'hourly' | 'piece_rate';

export interface WagePolicy {
  id: string;
  siteId: string;
  wageType: WageType;
  baseRate: number;
  overtimeMultiplier: number;
  effectiveFrom: string;
  effectiveTo: string | null;
  createdBy: string;
  taskType?: string; // for piece-rate policies
}

export type AttendanceEventType = 'check_in' | 'check_out' | 'absent' | 'half_day' | 'leave' | 'ack';

export interface AttendanceEvent {
  id: string;
  workerId: string;
  siteId: string;
  recordedBy: string;
  deviceId: string;
  clientEventId: string;
  eventType: AttendanceEventType;
  deviceTimestamp: string;
  serverReceivedAt: string | null;
  syncStatus: SyncStatus;
  acknowledged?: boolean;
}

export interface PieceRateEntry {
  id: string;
  workerId: string;
  recordedBy: string;
  clientEventId: string;
  taskType: string;
  quantity: number;
  rateSnapshot: number;
  workDate: string;
  verifiedBy: string | null;
  syncStatus: SyncStatus;
}

export interface OvertimeEntry {
  id: string;
  workerId: string;
  clientEventId: string;
  hours: number;
  workDate: string;
  approvedBy: string | null;
  syncStatus: SyncStatus;
}

export interface Advance {
  id: string;
  workerId: string;
  approvedBy: string;
  clientEventId: string;
  amount: number;
  outstandingBalance: number;
  reason: string;
  givenOn: string;
}

export interface Deduction {
  id: string;
  workerId: string;
  linkedAdvanceId: string | null;
  clientEventId: string;
  amount: number;
  reason: string;
  appliedOn: string;
}

export type PaymentMethod = 'cash' | 'bank_transfer' | 'upi' | 'cheque';
export type PaymentStatus = 'recorded' | 'pending' | 'failed';

export interface Payment {
  id: string;
  workerId: string;
  clientEventId: string;
  amount: number;
  periodStart: string;
  periodEnd: string;
  method: PaymentMethod;
  status: PaymentStatus;
  paidAt: string;
}

export interface WageStatement {
  id: string;
  workerId: string;
  periodStart: string;
  periodEnd: string;
  daysPresent: number;
  daysAbsent: number;
  gross: number;
  overtimePay: number;
  pieceRatePay: number;
  advancesRecovered: number;
  deductionsTotal: number;
  net: number;
  generatedAt: string;
  policySnapshotRef: string;
}

export type DisputeStatus = 'open' | 'reviewing' | 'resolved';

export interface Dispute {
  id: string;
  workerId: string;
  relatedEntryId: string;
  description: string;
  status: DisputeStatus;
  resolvedBy: string | null;
  resolutionNotes: string | null;
  raisedAt: string;
  resolvedAt: string | null;
}

export type LedgerEntityType =
  | 'attendance'
  | 'piece_rate'
  | 'overtime'
  | 'advance'
  | 'deduction'
  | 'payment'
  | 'worker'
  | 'site'
  | 'wage_statement'
  | 'sync'
  | 'policy_change'
  | 'dispute'
  | 'dispute_resolution'
  | 'conflict_resolution';

export interface LedgerEntry {
  seq: number;
  id: string;
  entityType: LedgerEntityType;
  entityId: string;
  eventType: string;
  payloadSummary: string;
  prevHash: string;
  thisHash: string;
  serverSignature: string;
  signedBy: string;
  deviceId: string | null;
  clientEventId: string | null;
  createdAt: string;
  tampered?: boolean; // demo-only flag to simulate a verification failure
}

export type ConflictEntityKind = 'attendance' | 'piece_rate' | 'overtime';

export interface ConflictPair {
  id: string;
  entityKind: ConflictEntityKind;
  workerId: string;
  workDate: string;
  eventA: { id: string; recordedBy: string; deviceId: string; value: string; timestamp: string };
  eventB: { id: string; recordedBy: string; deviceId: string; value: string; timestamp: string };
  status: 'open' | 'resolved';
  resolution?: {
    chosenEventId: string;
    resolvedBy: string;
    resolvedAt: string;
    notes: string;
  };
}

export interface OutboxItem {
  id: string;
  clientEventId: string;
  entityType: LedgerEntityType;
  summary: string;
  payload: Record<string, unknown>;
  status: SyncStatus;
  createdAt: string;
  deviceId: string;
}

export type AssistLanguage = 'en' | 'hi';

export interface AssistMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  language: AssistLanguage;
  isFallback?: boolean;
  timestamp: string;
}

export interface Notification {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
}
