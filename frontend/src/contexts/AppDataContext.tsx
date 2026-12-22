import React, { createContext, useContext, useEffect, useMemo, useState, useCallback } from 'react';
import type {
  User,
  Site,
  WagePolicy,
  AttendanceEvent,
  PieceRateEntry,
  OvertimeEntry,
  Advance,
  Deduction,
  Payment,
  Dispute,
  LedgerEntry,
  ConflictPair,
  OutboxItem,
  AttendanceEventType,
  OrgSettings,
} from '../types';
import { useAuth } from './AuthContext';
import { useOffline } from './OfflineContext';
import { useToast } from './ToastContext';
import { db, getOutbox, addOutboxItem, updateOutboxStatus } from '../offline/db';
import { runSync } from '../offline/syncEngine';
import { ApiError } from '../lib/apiClient';
import { clearCachedDeviceRegistration, ensureDeviceRegistered, getCachedDeviceId } from '../lib/device';
import { attendanceTimestampFor, dateKeyOfTimestamp, formatDateKey, todayKey } from '../utils/dates';
import * as adminApi from '../lib/api/admin';
import * as worklogApi from '../lib/api/worklog';
import * as wagesApi from '../lib/api/wages';
import * as disputesApi from '../lib/api/disputes';
import * as ledgerApi from '../lib/api/ledger';
import * as syncApi from '../lib/api/sync';
import {
  mapUser, mapSite, mapWagePolicy, mapAttendanceEvent, mapPieceRateEntry, mapOvertimeEntry,
  mapAdvance, mapDeduction, mapPayment, mapDispute, mapLedgerEntry, mapConflict,
} from '../lib/mappers';

interface NewWorkerInput {
  name: string;
  phone: string;
  siteId: string;
  wageType: User['wageType'];
  dailyRate: number;
}

interface AppDataContextValue {
  // reference/reference-like data, now fetched from the real backend
  workers: User[];
  sites: Site[];
  wagePolicies: WagePolicy[];
  attendanceEvents: AttendanceEvent[];
  pieceRateEntries: PieceRateEntry[];
  overtimeEntries: OvertimeEntry[];
  advances: Advance[];
  deductions: Deduction[];
  payments: Payment[];
  disputes: Dispute[];
  conflicts: ConflictPair[];
  ledgerEntries: LedgerEntry[];
  outbox: OutboxItem[];
  isSyncing: boolean;
  orgSettings: OrgSettings;

  // loading/error state for the initial load from the server (requirement: surface API failures, never silently fall back to mock data)
  isLoadingInitialData: boolean;
  loadError: string | null;
  reload: () => void;
  /**
   * Increments after every successful load from the server. Data that is
   * fetched per page (e.g. a worker's wage statement) depends on this so it
   * refetches whenever attendance, deductions or payments may have changed,
   * instead of showing a snapshot taken at sign-in.
   */
  dataVersion: number;

  // worker management
  addWorker: (input: NewWorkerInput) => Promise<void>;
  updateWorker: (id: string, patch: Partial<User>) => Promise<void>;
  setWorkerActive: (id: string, active: boolean) => Promise<void>;

  // site & policy management
  addSite: (input: { name: string; location: string; supervisorId: string }) => Promise<void>;
  addWagePolicy: (input: Omit<WagePolicy, 'id' | 'effectiveTo'>) => Promise<void>;
  updateOrgSettings: (patch: Partial<OrgSettings>) => void;

  // worklog
  /** `workDate` is a local YYYY-MM-DD date key; omit it to record for today. Future dates are refused. */
  recordAttendance: (input: { workerId: string; siteId: string; recordedBy: string; eventType: AttendanceEventType; workDate?: string }) => Promise<boolean>;
  recordPieceRate: (input: { workerId: string; recordedBy: string; taskType: string; quantity: number; rateSnapshot: number; workDate: string }) => Promise<void>;
  recordOvertime: (input: { workerId: string; hours: number; workDate: string; approvedBy: string | null }) => Promise<void>;
  acknowledgeAttendance: (attendanceId: string) => Promise<void>;

  // wage actions
  /** `givenOn` / `appliedOn` are local YYYY-MM-DD date keys and default to today. */
  addAdvance: (input: { workerId: string; approvedBy: string; amount: number; reason: string; givenOn?: string }) => Promise<boolean>;
  addDeduction: (input: { workerId: string; linkedAdvanceId: string | null; amount: number; reason: string; appliedOn?: string }) => Promise<boolean>;
  recordPayment: (input: { workerId: string; amount: number; periodStart: string; periodEnd: string; method: Payment['method'] }) => Promise<boolean>;

  // disputes & conflicts
  raiseDispute: (input: { workerId: string; relatedEntryId: string; description: string }) => Promise<void>;
  resolveDispute: (id: string, resolvedBy: string, resolutionNotes: string) => Promise<void>;
  resolveConflict: (id: string, chosenEventId: string, resolvedBy: string, notes: string) => Promise<void>;

  // sync
  syncNow: () => Promise<void>;
  retryFailedItem: (id: string) => Promise<void>;
  queueOfflineAction: (item: Omit<OutboxItem, 'id' | 'createdAt' | 'status'>) => Promise<OutboxItem>;
}

const AppDataContext = createContext<AppDataContextValue | undefined>(undefined);

const DEFAULT_ORG_SETTINGS: OrgSettings = {
  orgName: 'Karmic Workforce Collective',
  supportContact: '+91 98100 22334',
  defaultLanguage: 'en',
};

const DATA_CHANGE_KEY = 'karmic.data-change';

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof ApiError) return err.isNetworkError ? 'Cannot reach the server. Check your connection.' : err.message;
  return fallback;
}

function pendingAttendanceFromOutbox(item: OutboxItem): AttendanceEvent | null {
  if (item.entityType !== 'attendance') return null;
  const payload = item.payload;
  const workerId = typeof payload.workerId === 'string' ? payload.workerId : typeof payload.worker_id === 'string' ? payload.worker_id : null;
  const siteId = typeof payload.siteId === 'string' ? payload.siteId : typeof payload.site_id === 'string' ? payload.site_id : null;
  const eventType = typeof payload.eventType === 'string' ? payload.eventType : typeof payload.event_type === 'string' ? payload.event_type : null;
  const deviceTimestamp = typeof payload.device_timestamp === 'string' ? payload.device_timestamp : item.createdAt;
  if (!workerId || !siteId || !eventType) return null;
  return {
    id: `local-${item.id}`,
    workerId,
    siteId,
    recordedBy: typeof payload.recordedBy === 'string' ? payload.recordedBy : '',
    deviceId: item.deviceId,
    clientEventId: item.clientEventId,
    eventType: eventType as AttendanceEventType,
    deviceTimestamp,
    serverReceivedAt: null,
    syncStatus: item.status,
  };
}

function mergePendingAttendance(serverEvents: AttendanceEvent[], items: OutboxItem[]): AttendanceEvent[] {
  const serverEventIds = new Set(serverEvents.map((event) => event.clientEventId));
  const pending = items
    .filter((item) => item.status !== 'synced')
    .map(pendingAttendanceFromOutbox)
    .filter((event): event is AttendanceEvent => event !== null && !serverEventIds.has(event.clientEventId));
  return [...pending, ...serverEvents];
}

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const { isOnline } = useOffline();
  const { notify } = useToast();

  const [workers, setWorkers] = useState<User[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [wagePolicies, setWagePolicies] = useState<WagePolicy[]>([]);
  const [attendanceRaw, setAttendanceRaw] = useState<AttendanceEvent[]>([]);
  const [pieceRateEntries, setPieceRateEntries] = useState<PieceRateEntry[]>([]);
  const [overtimeEntries, setOvertimeEntries] = useState<OvertimeEntry[]>([]);
  const [advances, setAdvances] = useState<Advance[]>([]);
  const [deductions, setDeductions] = useState<Deduction[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [disputes, setDisputes] = useState<Dispute[]>([]);
  const [conflicts, setConflicts] = useState<ConflictPair[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>([]);
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [orgSettings, setOrgSettings] = useState<OrgSettings>(DEFAULT_ORG_SETTINGS);
  const [isLoadingInitialData, setIsLoadingInitialData] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [dataVersion, setDataVersion] = useState(0);

  useEffect(() => {
    (async () => {
      setOutbox(await getOutbox());
    })();
  }, []);

  const refreshOutbox = async () => setOutbox(await getOutbox());

  // Acknowledgement is modeled server-side as its own same-day 'ack' event,
  // never an edit of the original (design.md §4.1.4) — derive the visible
  // `acknowledged` flag here instead of baking it in at fetch time, so a
  // freshly-pushed ack event immediately flips the flag on rerender.
  const attendanceEvents = useMemo<AttendanceEvent[]>(() => {
    const ackKeys = new Set(
      attendanceRaw.filter((e) => e.eventType === 'ack').map((e) => `${e.workerId}|${dateKeyOfTimestamp(e.deviceTimestamp)}`),
    );
    return attendanceRaw.map((e) => ({ ...e, acknowledged: ackKeys.has(`${e.workerId}|${dateKeyOfTimestamp(e.deviceTimestamp)}`) }));
  }, [attendanceRaw]);

  // ---------------------------------------------------------------------
  // Initial load — scoped to what the signed-in role is actually allowed
  // and actually needs, per page usage (see integration report).
  // ---------------------------------------------------------------------
  useEffect(() => {
    if (!user) {
      setWorkers([]); setSites([]); setWagePolicies([]); setAttendanceRaw([]);
      setPieceRateEntries([]); setOvertimeEntries([]); setAdvances([]); setDeductions([]);
      setPayments([]); setDisputes([]); setConflicts([]); setLedgerEntries([]);
      setIsLoadingInitialData(false);
      return;
    }

    let cancelled = false;
    setIsLoadingInitialData(true);
    setLoadError(null);

    (async () => {
      try {
        const isElevated = user.role === 'admin' || user.role === 'supervisor';

        const [sitesWire, workersWire, policiesWire] = isElevated
          ? await Promise.all([adminApi.listSites(), adminApi.listWorkers({ limit: 100 }), adminApi.listWagePolicies()])
          : [[], [], []];

        if (cancelled) return;
        const mappedWorkers = isElevated ? workersWire.map(mapUser) : [user];
        const workerCountBySite = new Map<string, number>();
        mappedWorkers.forEach((w) => {
          if (w.siteId) workerCountBySite.set(w.siteId, (workerCountBySite.get(w.siteId) ?? 0) + 1);
        });
        setWorkers(mappedWorkers);
        setSites(sitesWire.map((s) => mapSite(s, workerCountBySite.get(s.id) ?? 0)));
        setWagePolicies(policiesWire.map(mapWagePolicy));

        // Per-worker worklog history: the backend only exposes per-worker
        // history endpoints (no org-wide list), so for elevated roles we
        // fan out across every worker in scope and flatten the results.
        const workerIds = isElevated ? mappedWorkers.filter((w) => w.role === 'worker').map((w) => w.id) : [user.id];
        const [attendanceLists, pieceLists, overtimeLists] = await Promise.all([
          Promise.all(workerIds.map((id) => worklogApi.getAttendanceHistory(id, 0, 100))),
          Promise.all(workerIds.map((id) => worklogApi.getPieceRateHistory(id, 0, 100))),
          Promise.all(workerIds.map((id) => worklogApi.getOvertimeHistory(id, 0, 100))),
        ]);
        if (cancelled) return;
        const currentOutbox = await getOutbox();
        if (cancelled) return;
        setOutbox(currentOutbox);
        const serverAttendance = attendanceLists.flat().map((e) => mapAttendanceEvent(e, new Set()));
        setAttendanceRaw(mergePendingAttendance(serverAttendance, currentOutbox));
        setPieceRateEntries(pieceLists.flat().map(mapPieceRateEntry));
        setOvertimeEntries(overtimeLists.flat().map(mapOvertimeEntry));

        // Advances/deductions/payments: admin sees everything, a worker's
        // own call is auto-scoped server-side to just their own records.
        const [advWire, dedWire, payWire] = isElevated
          ? await Promise.all([wagesApi.listAdvances(), wagesApi.listDeductions(), wagesApi.listPayments()])
          : await Promise.all([wagesApi.listAdvances(), wagesApi.listDeductions(), wagesApi.listPayments()]);
        if (cancelled) return;
        const recoveredByAdvance = new Map<string, number>();
        dedWire.forEach((d) => {
          if (d.linked_advance_id) recoveredByAdvance.set(d.linked_advance_id, (recoveredByAdvance.get(d.linked_advance_id) ?? 0) + Number(d.amount));
        });
        setAdvances(advWire.map((a) => mapAdvance(a, recoveredByAdvance.get(a.id) ?? 0)));
        setDeductions(dedWire.map(mapDeduction));
        setPayments(payWire.map(mapPayment));

        // Wage statements are intentionally not loaded here. A statement is
        // fetched by the page that shows it (see hooks/useWageStatement) for the
        // period the user picked, and refetched when `dataVersion` changes, so
        // it always reflects the latest attendance, deductions and payments.

        const disputesWire = await disputesApi.listDisputes();
        if (cancelled) return;
        setDisputes(disputesWire.map(mapDispute));

        if (user.role === 'admin') {
          const [ledgerWire, conflictsWire] = await Promise.all([
            ledgerApi.getLedgerEntries({ limit: 100 }),
            syncApi.listConflicts(),
          ]);
          if (cancelled) return;
          setLedgerEntries(ledgerWire.map(mapLedgerEntry));
          setConflicts(conflictsWire.map(mapConflict));
        } else {
          setLedgerEntries([]);
          setConflicts([]);
        }
        if (!cancelled) setDataVersion((v) => v + 1);
      } catch (err) {
        if (!cancelled) {
          setLoadError(errorMessage(err, 'Could not load data from the server.'));
          notify('error', errorMessage(err, 'Could not load data from the server.'));
        }
      } finally {
        if (!cancelled) setIsLoadingInitialData(false);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.role, reloadToken]);

  const reload = useCallback(() => setReloadToken((t) => t + 1), []);

  const refreshAfterMutation = useCallback(() => {
    // A storage event reaches other tabs in this browser, so workers viewing
    // their payment history get fresh server data after an admin records it.
    localStorage.setItem(DATA_CHANGE_KEY, `${Date.now()}:${crypto.randomUUID()}`);
    reload();
  }, [reload]);

  // A real browser session can receive a payment or attendance record from a
  // different user/device. Refresh on return to the tab instead of relying on
  // a stale one-time snapshot for the whole session.
  useEffect(() => {
    if (!user) return;
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') reload();
    };
    const refreshFromOtherTab = (event: StorageEvent) => {
      if (event.key === DATA_CHANGE_KEY) reload();
    };
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') reload();
    }, 30_000);
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    window.addEventListener('storage', refreshFromOtherTab);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
      window.removeEventListener('storage', refreshFromOtherTab);
    };
  }, [reload, user?.id]);

  // -------------------------------------------------------------------------
  // Worker management
  // -------------------------------------------------------------------------
  const addWorker: AppDataContextValue['addWorker'] = async (input) => {
    try {
      // The backend has no per-worker wageType/dailyRate column (compensation
      // is a per-site WagePolicy, not a per-worker field) — those two inputs
      // are accepted by this form for UI continuity but aren't persisted.
      // A default password is generated and shown to the admin so the new
      // worker can actually sign in; it matches the project's PIN-style
      // demo-credential convention (see design.md's two-tier login).
      const defaultPassword = '0000';
      const created = await adminApi.createWorker({
        name: input.name, phone: input.phone, role: 'worker',
        password: defaultPassword, pin: defaultPassword, site_id: input.siteId,
      });
      setWorkers((prev) => [mapUser(created), ...prev]);
      notify('success', `${input.name} was added as a worker. Default sign-in PIN: ${defaultPassword}.`);
      refreshAfterMutation();
    } catch (err) {
      notify('error', errorMessage(err, 'Could not add worker.'));
    }
  };

  const updateWorker: AppDataContextValue['updateWorker'] = async (id, patch) => {
    try {
      const backendPatch: { name?: string; site_id?: string; active?: boolean } = {};
      if (patch.name !== undefined) backendPatch.name = patch.name;
      if (patch.siteId !== undefined && patch.siteId !== null) backendPatch.site_id = patch.siteId;
      if (patch.active !== undefined) backendPatch.active = patch.active;

      const updated = Object.keys(backendPatch).length > 0 ? await adminApi.updateWorker(id, backendPatch) : null;
      setWorkers((prev) => prev.map((w) => (w.id === id ? { ...w, ...patch, ...(updated ? mapUser(updated) : {}) } : w)));
      notify('success', 'Worker details updated.');
      refreshAfterMutation();
    } catch (err) {
      notify('error', errorMessage(err, 'Could not update worker.'));
    }
  };

  const setWorkerActive: AppDataContextValue['setWorkerActive'] = async (id, active) => {
    try {
      const updated = await adminApi.updateWorker(id, { active });
      const mapped = mapUser(updated);
      setWorkers((prev) => prev.map((w) => (w.id === id ? { ...w, ...mapped } : w)));
      notify(active ? 'success' : 'warning', `${mapped.name} ${active ? 'reactivated' : 'deactivated'}. History is preserved, never deleted.`);
      refreshAfterMutation();
    } catch (err) {
      notify('error', errorMessage(err, 'Could not change worker status.'));
    }
  };

  // -------------------------------------------------------------------------
  // Sites & wage policies
  // -------------------------------------------------------------------------
  const addSite: AppDataContextValue['addSite'] = async (input) => {
    try {
      const created = await adminApi.createSite({ name: input.name, location: input.location, supervisor_id: input.supervisorId || null });
      setSites((prev) => [mapSite(created, 0), ...prev]);
      notify('success', `${input.name} was added as a worksite.`);
      refreshAfterMutation();
    } catch (err) {
      notify('error', errorMessage(err, 'Could not add worksite.'));
    }
  };

  const addWagePolicy: AppDataContextValue['addWagePolicy'] = async (input) => {
    try {
      const created = await adminApi.createWagePolicy({
        site_id: input.siteId,
        wage_type: input.wageType,
        base_rate: String(input.baseRate),
        overtime_multiplier: String(input.overtimeMultiplier),
        task_type: input.taskType ?? null,
        effective_from: input.effectiveFrom.slice(0, 10),
      });
      setWagePolicies((prev) => [mapWagePolicy(created), ...prev]);
      notify('success', 'New wage policy version created. Past statements remain reproducible.');
      refreshAfterMutation();
    } catch (err) {
      notify('error', errorMessage(err, 'Could not create wage policy.'));
    }
  };

  const updateOrgSettings: AppDataContextValue['updateOrgSettings'] = (patch) => {
    // No backend concept of org-wide settings — intentionally local-only (see integration report).
    setOrgSettings((prev) => ({ ...prev, ...patch }));
    notify('success', 'Organization settings updated.');
  };

  // -------------------------------------------------------------------------
  // WorkLog
  // -------------------------------------------------------------------------
  const recordAttendance: AppDataContextValue['recordAttendance'] = async (input) => {
    const clientEventId = crypto.randomUUID();
    // Attendance belongs to a calendar date. Send naive LOCAL wall-clock time
    // (not a UTC "Z" instant) so the stored date is the date the user picked.
    const workDate = input.workDate ?? todayKey();
    if (workDate > todayKey()) {
      notify('error', 'Attendance cannot be recorded for a future date.');
      return false;
    }
    const deviceTimestamp = attendanceTimestampFor(workDate);
    const worker = workers.find((w) => w.id === input.workerId);

    if (!isOnline) {
      const queued = await queueOfflineAction({
        clientEventId,
        entityType: 'attendance',
        summary: `${worker?.name ?? 'Worker'} — ${input.eventType.replace('_', ' ')} for ${formatDateKey(workDate)} recorded offline`,
        payload: {
          workerId: input.workerId,
          siteId: input.siteId,
          recordedBy: input.recordedBy,
          eventType: input.eventType,
          device_timestamp: deviceTimestamp,
          work_date: workDate,
        },
        deviceId: getCachedDeviceId(user?.id) ?? 'unregistered-device',
      });
      const optimistic = pendingAttendanceFromOutbox(queued);
      if (optimistic) setAttendanceRaw((prev) => [optimistic, ...prev]);
      notify('warning', 'You are offline. Attendance is visible as pending and queued for sync.');
      return true;
    }

    try {
      // Confirm the server device before every direct write. This repairs a
      // cached browser ID after a dev database reset instead of failing with
      // an opaque foreign-key/duplicate error.
      if (!user) throw new Error('You must be signed in to record attendance.');
      const deviceId = await ensureDeviceRegistered(user.id);
      const created = await worklogApi.createAttendanceEvent({
        worker_id: input.workerId,
        site_id: input.siteId,
        event_type: input.eventType,
        device_timestamp: deviceTimestamp,
        client_event_id: clientEventId,
        device_id: deviceId,
      });
      setAttendanceRaw((prev) => [mapAttendanceEvent(created, new Set()), ...prev]);
      notify('success', `Attendance recorded for ${worker?.name ?? 'worker'}${workDate === todayKey() ? '' : ` on ${formatDateKey(workDate)}`}.`);
      refreshAfterMutation();
      return true;
    } catch (err) {
      if (err instanceof ApiError && err.status === 422) clearCachedDeviceRegistration(user?.id);
      notify('error', errorMessage(err, 'Could not record attendance.'));
      return false;
    }
  };

  const recordPieceRate: AppDataContextValue['recordPieceRate'] = async (input) => {
    const worker = workers.find((w) => w.id === input.workerId);

    if (!isOnline) {
      queueOfflineAction({
        clientEventId: crypto.randomUUID(),
        entityType: 'piece_rate',
        summary: `${worker?.name ?? 'Worker'} — ${input.quantity} units (${input.taskType}) logged offline`,
        payload: { ...input, work_date: input.workDate },
        deviceId: getCachedDeviceId(user?.id) ?? 'unregistered-device',
      });
      notify('warning', 'You are offline. Piece-rate entry saved locally and queued for sync.');
      return;
    }

    try {
      const created = await worklogApi.createPieceRateEntry({
        worker_id: input.workerId, task_type: input.taskType, quantity: input.quantity.toFixed(2),
        rate_snapshot: input.rateSnapshot.toFixed(2), work_date: input.workDate, client_event_id: crypto.randomUUID(),
      });
      setPieceRateEntries((prev) => [mapPieceRateEntry(created), ...prev]);
      notify('success', `${input.quantity} units logged for ${worker?.name ?? 'worker'}.`);
      refreshAfterMutation();
    } catch (err) {
      notify('error', errorMessage(err, 'Could not log piece-rate entry.'));
    }
  };

  const recordOvertime: AppDataContextValue['recordOvertime'] = async (input) => {
    const worker = workers.find((w) => w.id === input.workerId);

    if (!isOnline) {
      queueOfflineAction({
        clientEventId: crypto.randomUUID(),
        entityType: 'overtime',
        summary: `${worker?.name ?? 'Worker'} — ${input.hours} hrs overtime logged offline`,
        payload: { ...input, work_date: input.workDate },
        deviceId: getCachedDeviceId(user?.id) ?? 'unregistered-device',
      });
      notify('warning', 'You are offline. Overtime entry saved locally and queued for sync.');
      return;
    }

    try {
      const created = await worklogApi.createOvertimeEntry({
        worker_id: input.workerId, hours: input.hours.toFixed(2), work_date: input.workDate, client_event_id: crypto.randomUUID(),
      });
      setOvertimeEntries((prev) => [mapOvertimeEntry(created), ...prev]);
      notify('success', `${input.hours} hrs overtime logged for ${worker?.name ?? 'worker'}.`);
      refreshAfterMutation();
    } catch (err) {
      notify('error', errorMessage(err, 'Could not log overtime entry.'));
    }
  };

  const acknowledgeAttendance: AppDataContextValue['acknowledgeAttendance'] = async (attendanceId) => {
    const original = attendanceRaw.find((a) => a.id === attendanceId);
    if (!original) return;
    try {
      if (!user) throw new Error('You must be signed in to acknowledge attendance.');
      const created = await worklogApi.createAttendanceEvent({
        worker_id: original.workerId,
        site_id: original.siteId,
        event_type: 'ack',
        device_timestamp: original.deviceTimestamp,
        client_event_id: crypto.randomUUID(),
        device_id: await ensureDeviceRegistered(user.id),
      });
      setAttendanceRaw((prev) => [mapAttendanceEvent(created, new Set()), ...prev]);
      notify('success', 'Entry acknowledged. This is recorded as its own event, not an edit.');
      refreshAfterMutation();
    } catch (err) {
      notify('error', errorMessage(err, 'Could not acknowledge entry.'));
    }
  };

  // -------------------------------------------------------------------------
  // Wage actions
  // -------------------------------------------------------------------------
  const addAdvance: AppDataContextValue['addAdvance'] = async (input) => {
    try {
      const created = await wagesApi.createAdvance({
        worker_id: input.workerId, amount: input.amount.toFixed(2), reason: input.reason,
        given_on: input.givenOn ?? todayKey(), client_event_id: crypto.randomUUID(),
      });
      setAdvances((prev) => [mapAdvance(created, 0), ...prev]);
      notify('success', `Advance of ₹${input.amount} recorded.`);
      refreshAfterMutation();
      return true;
    } catch (err) {
      notify('error', errorMessage(err, 'Could not record advance.'));
      return false;
    }
  };

  const addDeduction: AppDataContextValue['addDeduction'] = async (input) => {
    try {
      const created = await wagesApi.createDeduction({
        worker_id: input.workerId, linked_advance_id: input.linkedAdvanceId, amount: input.amount.toFixed(2),
        reason: input.reason, applied_on: input.appliedOn ?? todayKey(), client_event_id: crypto.randomUUID(),
      });
      setDeductions((prev) => [mapDeduction(created), ...prev]);
      if (input.linkedAdvanceId) {
        setAdvances((prev) =>
          prev.map((a) =>
            a.id === input.linkedAdvanceId ? { ...a, outstandingBalance: Math.max(0, Math.round((a.outstandingBalance - input.amount) * 100) / 100) } : a,
          ),
        );
      }
      notify('success', `Deduction of ₹${input.amount} applied. It is subtracted from this worker's net pay for the period it falls in.`);
      refreshAfterMutation();
      return true;
    } catch (err) {
      notify('error', errorMessage(err, 'Could not apply deduction.'));
      return false;
    }
  };

  const recordPayment: AppDataContextValue['recordPayment'] = async (input) => {
    try {
      const created = await wagesApi.createPayment({
        worker_id: input.workerId,
        amount: input.amount.toFixed(2),
        period_start: input.periodStart.slice(0, 10),
        period_end: input.periodEnd.slice(0, 10),
        method: input.method,
        client_event_id: crypto.randomUUID(),
      });
      setPayments((prev) => [mapPayment(created), ...prev]);
      notify('success', `Payment of ₹${input.amount} recorded. This updates the worker's payment history.`);
      refreshAfterMutation();
      return true;
    } catch (err) {
      notify('error', errorMessage(err, 'Could not record payment.'));
      return false;
    }
  };

  // -------------------------------------------------------------------------
  // Disputes & conflicts
  // -------------------------------------------------------------------------
  const raiseDispute: AppDataContextValue['raiseDispute'] = async (input) => {
    try {
      const created = await disputesApi.createDispute({ related_entry_id: input.relatedEntryId, description: input.description });
      setDisputes((prev) => [mapDispute(created), ...prev]);
      notify('success', 'Dispute raised. Your supervisor and admin can now see it — the original entry stays unchanged.');
      refreshAfterMutation();
    } catch (err) {
      notify('error', errorMessage(err, 'Could not raise dispute.'));
    }
  };

  const resolveDispute: AppDataContextValue['resolveDispute'] = async (id, _resolvedBy, resolutionNotes) => {
    try {
      const updated = await disputesApi.updateDispute(id, { status: 'resolved', resolution_notes: resolutionNotes });
      setDisputes((prev) => prev.map((d) => (d.id === id ? mapDispute(updated) : d)));
      notify('success', 'Dispute marked resolved.');
      refreshAfterMutation();
    } catch (err) {
      notify('error', errorMessage(err, 'Could not resolve dispute.'));
    }
  };

  const resolveConflict: AppDataContextValue['resolveConflict'] = async (id, chosenEventId, _resolvedBy, notes) => {
    const conflict = conflicts.find((c) => c.id === id);
    if (!conflict) return;
    const decision = chosenEventId === conflict.eventB.id ? 'apply_new' : 'keep_existing';
    try {
      await syncApi.resolveConflict(id, decision, notes);
      const refreshed = await syncApi.listConflicts();
      setConflicts(refreshed.map(mapConflict));
      notify('success', 'Conflict resolved. Both original events remain visible in the ledger.');
      refreshAfterMutation();
    } catch (err) {
      notify('error', errorMessage(err, 'Could not resolve conflict.'));
    }
  };

  // -------------------------------------------------------------------------
  // Sync / offline outbox
  // -------------------------------------------------------------------------
  const queueOfflineAction: AppDataContextValue['queueOfflineAction'] = async (item) => {
    const newItem: OutboxItem = {
      ...item,
      id: crypto.randomUUID(),
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    await addOutboxItem(newItem);
    await refreshOutbox();
    return newItem;
  };

  const syncNow: AppDataContextValue['syncNow'] = async () => {
    if (!isOnline) {
      notify('error', 'Cannot sync while offline. Reconnect first.');
      return;
    }
    if (!user) {
      notify('error', 'You must be signed in to synchronize.');
      return;
    }
    setIsSyncing(true);
    try {
      const result = await runSync(user.id);
      await refreshOutbox();
      if (result.attempted === 0) {
        notify('info', 'Nothing to sync — everything is already up to date.');
      } else {
        const hasConflicts = result.conflicts.length > 0;
        const hasFailed = result.failed.length > 0;
        notify(
          hasFailed ? 'warning' : hasConflicts ? 'warning' : 'success',
          `Sync complete: ${result.synced.length} synced${hasConflicts ? `, ${result.conflicts.length} conflict(s) queued for admin` : ''}${hasFailed ? `, ${result.failed.length} failed` : ''}.`,
        );
      }
      refreshAfterMutation();
    } finally {
      setIsSyncing(false);
    }
  };

  const retryFailedItem: AppDataContextValue['retryFailedItem'] = async (id) => {
    await updateOutboxStatus(id, 'pending');
    await refreshOutbox();
    notify('info', 'Queued for retry on next sync.');
  };

  const value = useMemo<AppDataContextValue>(
    () => ({
      workers,
      sites,
      wagePolicies,
      attendanceEvents,
      pieceRateEntries,
      overtimeEntries,
      advances,
      deductions,
      payments,
      disputes,
      conflicts,
      ledgerEntries,
      outbox,
      isSyncing,
      orgSettings,
      isLoadingInitialData,
      loadError,
      reload,
      dataVersion,
      addWorker,
      updateWorker,
      setWorkerActive,
      addSite,
      addWagePolicy,
      updateOrgSettings,
      recordAttendance,
      recordPieceRate,
      recordOvertime,
      acknowledgeAttendance,
      addAdvance,
      addDeduction,
      recordPayment,
      raiseDispute,
      resolveDispute,
      resolveConflict,
      syncNow,
      retryFailedItem,
      queueOfflineAction,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [workers, sites, wagePolicies, attendanceEvents, pieceRateEntries, overtimeEntries, advances, deductions, payments, disputes, conflicts, ledgerEntries, outbox, isSyncing, isOnline, orgSettings, isLoadingInitialData, loadError, dataVersion, user?.id],
  );

  return (
    <AppDataContext.Provider value={value}>
      {loadError && !isLoadingInitialData && (
        <div role="alert" className="bg-amber-50 text-amber-800 text-sm px-4 py-2 text-center border-b border-amber-200">
          Couldn&apos;t load the latest data from the server ({loadError}). Showing what&apos;s available —{' '}
          <button onClick={reload} className="underline font-medium">
            retry
          </button>
          .
        </div>
      )}
      {children}
    </AppDataContext.Provider>
  );
}

export function useAppData(): AppDataContextValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used within AppDataProvider');
  return ctx;
}

// re-export db helper for components that want raw Dexie access (rare)
export { db };
