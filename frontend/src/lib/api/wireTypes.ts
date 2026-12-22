// Exact wire-format shapes returned/accepted by the FastAPI backend
// (field names verbatim from app/schemas/*.py). These are intentionally
// snake_case and string-encoded-Decimal, matching the API exactly; see
// src/lib/mappers.ts for the boundary conversion into the frontend's
// camelCase, numeric `types/index.ts` shapes.

export interface UserResponseWire {
  id: string;
  name: string;
  phone: string;
  role: 'worker' | 'supervisor' | 'admin';
  site_id: string | null;
  active: boolean;
  created_at: string;
}

export interface TokenWire {
  access_token: string;
  refresh_token: string;
  token_type: string;
  user: UserResponseWire;
}

export interface DeviceResponseWire {
  id: string;
  user_id: string;
  fingerprint: string;
  registered_at: string;
  last_synced_at: string | null;
}

export interface SiteResponseWire {
  id: string;
  name: string;
  location: string;
  supervisor_id: string | null;
  created_at: string;
}

export interface WagePolicyResponseWire {
  id: string;
  site_id: string;
  wage_type: 'daily' | 'hourly' | 'piece_rate';
  base_rate: string;
  overtime_multiplier: string;
  task_type: string | null;
  effective_from: string;
  effective_to: string | null;
  created_by: string;
  created_at: string;
}

export interface AttendanceEventResponseWire {
  id: string;
  worker_id: string;
  site_id: string;
  recorded_by: string;
  device_id: string | null;
  client_event_id: string;
  event_type: 'check_in' | 'check_out' | 'absent' | 'half_day' | 'leave' | 'ack';
  device_timestamp: string;
  server_received_at: string;
}

export interface PieceRateEntryResponseWire {
  id: string;
  worker_id: string;
  recorded_by: string;
  task_type: string;
  quantity: string;
  rate_snapshot: string;
  work_date: string;
  verified_by: string | null;
  created_at: string;
}

export interface OvertimeEntryResponseWire {
  id: string;
  worker_id: string;
  hours: string;
  work_date: string;
  approved_by: string | null;
  created_at: string;
}

export interface AdvanceResponseWire {
  id: string;
  worker_id: string;
  approved_by: string;
  amount: string;
  reason: string;
  given_on: string;
  created_at: string;
}

export interface DeductionResponseWire {
  id: string;
  worker_id: string;
  linked_advance_id: string | null;
  amount: string;
  reason: string;
  applied_on: string;
  created_at: string;
}

export interface PaymentResponseWire {
  id: string;
  worker_id: string;
  amount: string;
  period_start: string;
  period_end: string;
  method: 'cash' | 'bank_transfer' | 'upi' | 'cheque';
  status: string;
  paid_at: string;
}

export interface WageStatementResponseWire {
  id: string;
  worker_id: string;
  period_start: string;
  period_end: string;
  days_present: number;
  days_absent: number;
  gross: string;
  overtime_pay: string;
  piece_rate_pay: string;
  advances_recovered: string;
  deductions_total: string;
  net: string;
  generated_at: string;
  policy_snapshot_ref: string | null;
}

export interface DisputeResponseWire {
  id: string;
  worker_id: string;
  related_entry_id: string;
  description: string;
  status: 'open' | 'reviewing' | 'resolved';
  resolved_by: string | null;
  resolution_notes: string | null;
  raised_at: string;
  resolved_at: string | null;
}

export interface LedgerEntryResponseWire {
  seq: number;
  id: string;
  entity_type: string;
  entity_id: string;
  event_type: string;
  payload: Record<string, unknown>;
  prev_hash: string;
  this_hash: string;
  server_signature: string;
  client_signature: string | null;
  signed_by: string;
  device_id: string | null;
  client_event_id: string | null;
  created_at: string;
}

export interface LedgerVerifyResponseWire {
  is_valid: boolean;
  verified: boolean;
  total_entries: number;
  total_events: number;
  invalid_events: number;
  first_mismatch_seq: number | null;
  first_invalid_event: string | null;
  error_message: string | null;
  message: string;
  head_hash: string | null;
  checkpoint_warning: string | null;
}

export interface AdminDashboardWire {
  total_workers: number;
  total_sites: number;
  total_work_logs: number;
  total_advances: number;
  total_wages_paid: number;
}

export interface SyncEventPayloadWire {
  client_event_id: string;
  entity_type: 'attendance' | 'piece_rate' | 'overtime';
  payload: Record<string, unknown>;
  original_event_at?: string;
  client_submitted_at?: string;
  client_signature?: string | null;
}

export interface SyncEventResultWire {
  client_event_id: string;
  status: 'applied' | 'duplicate' | 'conflict' | 'rejected';
  server_entry_id?: string | null;
  message?: string | null;
}

export interface SyncPushResponseWire {
  results: SyncEventResultWire[];
  total_events: number;
  applied: number;
  duplicates: number;
  conflicts: number;
  rejected: number;
}

export interface SyncPullResponseWire {
  entries: Array<{
    seq: number;
    id: string;
    entity_type: string;
    entity_id: string;
    event_type: string;
    payload: Record<string, unknown>;
    this_hash: string;
    signed_by: string;
    created_at: string;
  }>;
  last_seq: number;
  has_more: boolean;
}

export interface ConflictItemResponseWire {
  id: string;
  device_id: string;
  client_event_id: string;
  entity_type: string;
  payload: Record<string, unknown>;
  status: 'conflict' | 'resolved';
  created_at: string;
  resolved_by: string | null;
  resolution: 'keep_existing' | 'apply_new' | null;
  resolution_notes: string | null;
  resolved_at: string | null;
  conflicting_entry: {
    seq: number;
    id: string;
    device_id: string | null;
    payload: Record<string, unknown>;
    created_at: string;
  } | null;
}

export interface AssistResponseWire {
  answer: string;
  is_fallback: boolean;
  fallback_reason: string | null;
  context: Record<string, unknown>;
}
