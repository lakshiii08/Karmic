import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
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
  WageStatement,
  Dispute,
  LedgerEntry,
  ConflictPair,
  OutboxItem,
  AttendanceEventType,
} from '../types';
import * as seed from '../data/mockData';
import { mockHash } from '../utils/hash';
import { makeId, makeClientEventId } from '../utils/id';
import { useOffline } from './OfflineContext';
import { useToast } from './ToastContext';
import { db, seedOutboxIfEmpty, getOutbox, addOutboxItem, updateOutboxStatus, removeOutboxItem } from '../offline/db';
import { runSync } from '../offline/syncEngine';

interface NewWorkerInput {
  name: string;
  phone: string;
  siteId: string;
  wageType: User['wageType'];
  dailyRate: number;
}

interface AppDataContextValue {
  // reference/reference-like data (mutable copies of mock seed data)
  workers: User[];
  sites: Site[];
  wagePolicies: WagePolicy[];
  attendanceEvents: AttendanceEvent[];
  pieceRateEntries: PieceRateEntry[];
  overtimeEntries: OvertimeEntry[];
  advances: Advance[];
  deductions: Deduction[];
  payments: Payment[];
  wageStatements: WageStatement[];
  disputes: Dispute[];
  conflicts: ConflictPair[];
  ledgerEntries: LedgerEntry[];
  outbox: OutboxItem[];
  isSyncing: boolean;

  // worker management
  addWorker: (input: NewWorkerInput) => void;
  updateWorker: (id: string, patch: Partial<User>) => void;
  setWorkerActive: (id: string, active: boolean) => void;

  // site & policy management
  addSite: (input: { name: string; location: string; supervisorId: string }) => void;
  addWagePolicy: (input: Omit<WagePolicy, 'id' | 'effectiveTo'>) => void;

  // worklog
  recordAttendance: (input: { workerId: string; siteId: string; recordedBy: string; eventType: AttendanceEventType }) => void;
  recordPieceRate: (input: { workerId: string; recordedBy: string; taskType: string; quantity: number; rateSnapshot: number; workDate: string }) => void;
  recordOvertime: (input: { workerId: string; hours: number; workDate: string; approvedBy: string | null }) => void;
  acknowledgeAttendance: (attendanceId: string) => void;

  // wage actions
  addAdvance: (input: { workerId: string; approvedBy: string; amount: number; reason: string }) => void;
  addDeduction: (input: { workerId: string; linkedAdvanceId: string | null; amount: number; reason: string }) => void;
  recordPayment: (input: { workerId: string; amount: number; periodStart: string; periodEnd: string; method: Payment['method'] }) => void;

  // disputes & conflicts
  raiseDispute: (input: { workerId: string; relatedEntryId: string; description: string }) => void;
  resolveDispute: (id: string, resolvedBy: string, resolutionNotes: string) => void;
  resolveConflict: (id: string, chosenEventId: string, resolvedBy: string, notes: string) => void;

  // sync
  syncNow: () => Promise<void>;
  retryFailedItem: (id: string) => Promise<void>;
  queueOfflineAction: (item: Omit<OutboxItem, 'id' | 'createdAt' | 'status'>) => void;
}

const AppDataContext = createContext<AppDataContextValue | undefined>(undefined);

function appendLedgerEntry(
  prevChain: LedgerEntry[],
  entry: Omit<LedgerEntry, 'seq' | 'id' | 'prevHash' | 'thisHash' | 'serverSignature'>,
): LedgerEntry {
  const seq = (prevChain[prevChain.length - 1]?.seq ?? 0) + 1;
  const prevHash = prevChain[prevChain.length - 1]?.thisHash ?? 'GENESIS';
  const thisHash = mockHash(entry.payloadSummary, prevHash, seq);
  return {
    ...entry,
    seq,
    id: `ledger-${seq}`,
    prevHash,
    thisHash,
    serverSignature: `sig-${thisHash.slice(0, 6)}`,
  };
}

export function AppDataProvider({ children }: { children: React.ReactNode }) {
  const { isOnline } = useOffline();
  const { notify } = useToast();

  const [workers, setWorkers] = useState<User[]>(seed.workers);
  const [sites, setSites] = useState<Site[]>(seed.sites);
  const [wagePolicies, setWagePolicies] = useState<WagePolicy[]>(seed.wagePolicies);
  const [attendanceEvents, setAttendanceEvents] = useState<AttendanceEvent[]>(seed.attendanceEvents);
  const [pieceRateEntries, setPieceRateEntries] = useState<PieceRateEntry[]>(seed.pieceRateEntries);
  const [overtimeEntries, setOvertimeEntries] = useState<OvertimeEntry[]>(seed.overtimeEntries);
  const [advances, setAdvances] = useState<Advance[]>(seed.advances);
  const [deductions, setDeductions] = useState<Deduction[]>(seed.deductions);
  const [payments, setPayments] = useState<Payment[]>(seed.payments);
  const [wageStatements] = useState<WageStatement[]>(seed.wageStatements);
  const [disputes, setDisputes] = useState<Dispute[]>(seed.disputes);
  const [conflicts, setConflicts] = useState<ConflictPair[]>(seed.conflicts);
  const [ledgerEntries, setLedgerEntries] = useState<LedgerEntry[]>(seed.ledgerEntries);
  const [outbox, setOutbox] = useState<OutboxItem[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);

  useEffect(() => {
    (async () => {
      await seedOutboxIfEmpty(seed.seedOutboxItems);
      setOutbox(await getOutbox());
    })();
  }, []);

  const refreshOutbox = async () => setOutbox(await getOutbox());

  const pushLedger = (entry: Omit<LedgerEntry, 'seq' | 'id' | 'prevHash' | 'thisHash' | 'serverSignature'>) => {
    setLedgerEntries((prev) => [...prev, appendLedgerEntry(prev, entry)]);
  };

  // -------------------------------------------------------------------------
  // Worker management
  // -------------------------------------------------------------------------
  const addWorker: AppDataContextValue['addWorker'] = (input) => {
    const newWorker: User = {
      id: makeId('u-wrk'),
      name: input.name,
      phone: input.phone,
      role: 'worker',
      siteId: input.siteId,
      active: true,
      avatarColor: '#1c7052',
      dailyRate: input.dailyRate,
      wageType: input.wageType,
      joinedOn: new Date().toISOString(),
      pin: '0000',
    };
    setWorkers((prev) => [newWorker, ...prev]);
    notify('success', `${input.name} was added as a worker.`);
  };

  const updateWorker: AppDataContextValue['updateWorker'] = (id, patch) => {
    setWorkers((prev) => prev.map((w) => (w.id === id ? { ...w, ...patch } : w)));
    notify('success', 'Worker details updated.');
  };

  const setWorkerActive: AppDataContextValue['setWorkerActive'] = (id, active) => {
    setWorkers((prev) => prev.map((w) => (w.id === id ? { ...w, active } : w)));
    const worker = workers.find((w) => w.id === id);
    notify(active ? 'success' : 'warning', `${worker?.name ?? 'Worker'} ${active ? 'reactivated' : 'deactivated'}. History is preserved, never deleted.`);
  };

  // -------------------------------------------------------------------------
  // Sites & wage policies
  // -------------------------------------------------------------------------
  const addSite: AppDataContextValue['addSite'] = (input) => {
    const newSite: Site = {
      id: makeId('site'),
      name: input.name,
      location: input.location,
      supervisorId: input.supervisorId,
      workerCount: 0,
      status: 'active',
      startedOn: new Date().toISOString(),
    };
    setSites((prev) => [newSite, ...prev]);
    notify('success', `${input.name} was added as a worksite.`);
  };

  const addWagePolicy: AppDataContextValue['addWagePolicy'] = (input) => {
    setWagePolicies((prev) => {
      const closedOld = prev.map((p) =>
        p.siteId === input.siteId && p.wageType === input.wageType && p.effectiveTo === null
          ? { ...p, effectiveTo: input.effectiveFrom }
          : p,
      );
      const newPolicy: WagePolicy = { ...input, id: makeId('wp'), effectiveTo: null };
      return [newPolicy, ...closedOld];
    });
    pushLedger({
      entityType: 'policy_change',
      entityId: 'pending',
      eventType: 'wage_policy_versioned',
      payloadSummary: `site=${input.siteId};type=${input.wageType};rate=${input.baseRate};from=${input.effectiveFrom}`,
      signedBy: input.createdBy,
      deviceId: null,
      clientEventId: null,
      createdAt: new Date().toISOString(),
    });
    notify('success', 'New wage policy version created. Past statements remain reproducible.');
  };

  // -------------------------------------------------------------------------
  // WorkLog
  // -------------------------------------------------------------------------
  const recordAttendance: AppDataContextValue['recordAttendance'] = (input) => {
    const clientEventId = makeClientEventId();
    const now = new Date().toISOString();
    const worker = workers.find((w) => w.id === input.workerId);

    if (!isOnline) {
      queueOfflineAction({
        clientEventId,
        entityType: 'attendance',
        summary: `${worker?.name ?? 'Worker'} — ${input.eventType.replace('_', ' ')} recorded offline`,
        payload: input,
        deviceId: 'this-device',
      });
      notify('warning', 'You are offline. Attendance saved locally and queued for sync.');
      return;
    }

    const event: AttendanceEvent = {
      id: makeId('att'),
      workerId: input.workerId,
      siteId: input.siteId,
      recordedBy: input.recordedBy,
      deviceId: 'this-device',
      clientEventId,
      eventType: input.eventType,
      deviceTimestamp: now,
      serverReceivedAt: now,
      syncStatus: 'synced',
      acknowledged: false,
    };
    setAttendanceEvents((prev) => [event, ...prev]);
    pushLedger({
      entityType: 'attendance',
      entityId: event.id,
      eventType: event.eventType,
      payloadSummary: `worker=${input.workerId};site=${input.siteId};type=${input.eventType};date=${now.slice(0, 10)}`,
      signedBy: input.recordedBy,
      deviceId: event.deviceId,
      clientEventId,
      createdAt: now,
    });
    notify('success', `Attendance recorded for ${worker?.name ?? 'worker'}.`);
  };

  const recordPieceRate: AppDataContextValue['recordPieceRate'] = (input) => {
    const clientEventId = makeClientEventId();
    const now = new Date().toISOString();
    const worker = workers.find((w) => w.id === input.workerId);

    if (!isOnline) {
      queueOfflineAction({
        clientEventId,
        entityType: 'piece_rate',
        summary: `${worker?.name ?? 'Worker'} — ${input.quantity} units (${input.taskType}) logged offline`,
        payload: input,
        deviceId: 'this-device',
      });
      notify('warning', 'You are offline. Piece-rate entry saved locally and queued for sync.');
      return;
    }

    const entry: PieceRateEntry = {
      id: makeId('pr'),
      workerId: input.workerId,
      recordedBy: input.recordedBy,
      clientEventId,
      taskType: input.taskType,
      quantity: input.quantity,
      rateSnapshot: input.rateSnapshot,
      workDate: input.workDate,
      verifiedBy: input.recordedBy,
      syncStatus: 'synced',
    };
    setPieceRateEntries((prev) => [entry, ...prev]);
    pushLedger({
      entityType: 'piece_rate',
      entityId: entry.id,
      eventType: 'piece_rate_logged',
      payloadSummary: `worker=${input.workerId};task=${input.taskType};qty=${input.quantity};rate=${input.rateSnapshot};date=${input.workDate}`,
      signedBy: input.recordedBy,
      deviceId: 'this-device',
      clientEventId,
      createdAt: now,
    });
    notify('success', `${input.quantity} units logged for ${worker?.name ?? 'worker'}.`);
  };

  const recordOvertime: AppDataContextValue['recordOvertime'] = (input) => {
    const clientEventId = makeClientEventId();
    const now = new Date().toISOString();
    const worker = workers.find((w) => w.id === input.workerId);

    if (!isOnline) {
      queueOfflineAction({
        clientEventId,
        entityType: 'overtime',
        summary: `${worker?.name ?? 'Worker'} — ${input.hours} hrs overtime logged offline`,
        payload: input,
        deviceId: 'this-device',
      });
      notify('warning', 'You are offline. Overtime entry saved locally and queued for sync.');
      return;
    }

    const entry: OvertimeEntry = {
      id: makeId('ot'),
      workerId: input.workerId,
      clientEventId,
      hours: input.hours,
      workDate: input.workDate,
      approvedBy: input.approvedBy,
      syncStatus: 'synced',
    };
    setOvertimeEntries((prev) => [entry, ...prev]);
    pushLedger({
      entityType: 'overtime',
      entityId: entry.id,
      eventType: 'overtime_logged',
      payloadSummary: `worker=${input.workerId};hours=${input.hours};date=${input.workDate}`,
      signedBy: input.approvedBy ?? 'pending-approval',
      deviceId: 'this-device',
      clientEventId,
      createdAt: now,
    });
    notify('success', `${input.hours} hrs overtime logged for ${worker?.name ?? 'worker'}.`);
  };

  const acknowledgeAttendance: AppDataContextValue['acknowledgeAttendance'] = (attendanceId) => {
    setAttendanceEvents((prev) => prev.map((a) => (a.id === attendanceId ? { ...a, acknowledged: true } : a)));
    pushLedger({
      entityType: 'attendance',
      entityId: attendanceId,
      eventType: 'ack',
      payloadSummary: `entry=${attendanceId};action=acknowledged`,
      signedBy: 'worker',
      deviceId: 'this-device',
      clientEventId: null,
      createdAt: new Date().toISOString(),
    });
    notify('success', 'Entry acknowledged. This is recorded as its own event, not an edit.');
  };

  // -------------------------------------------------------------------------
  // Wage actions
  // -------------------------------------------------------------------------
  const addAdvance: AppDataContextValue['addAdvance'] = (input) => {
    const now = new Date().toISOString();
    const advance: Advance = {
      id: makeId('adv'),
      workerId: input.workerId,
      approvedBy: input.approvedBy,
      clientEventId: makeClientEventId(),
      amount: input.amount,
      outstandingBalance: input.amount,
      reason: input.reason,
      givenOn: now,
    };
    setAdvances((prev) => [advance, ...prev]);
    pushLedger({
      entityType: 'advance',
      entityId: advance.id,
      eventType: 'advance_given',
      payloadSummary: `worker=${input.workerId};amount=${input.amount};reason=${input.reason}`,
      signedBy: input.approvedBy,
      deviceId: null,
      clientEventId: advance.clientEventId,
      createdAt: now,
    });
    notify('success', `Advance of ₹${input.amount} recorded.`);
  };

  const addDeduction: AppDataContextValue['addDeduction'] = (input) => {
    const now = new Date().toISOString();
    const deduction: Deduction = {
      id: makeId('ded'),
      workerId: input.workerId,
      linkedAdvanceId: input.linkedAdvanceId,
      clientEventId: makeClientEventId(),
      amount: input.amount,
      reason: input.reason,
      appliedOn: now,
    };
    setDeductions((prev) => [deduction, ...prev]);
    if (input.linkedAdvanceId) {
      setAdvances((prev) =>
        prev.map((a) =>
          a.id === input.linkedAdvanceId
            ? { ...a, outstandingBalance: Math.max(0, a.outstandingBalance - input.amount) }
            : a,
        ),
      );
    }
    pushLedger({
      entityType: 'deduction',
      entityId: deduction.id,
      eventType: 'deduction_applied',
      payloadSummary: `worker=${input.workerId};amount=${input.amount};reason=${input.reason}`,
      signedBy: 'admin',
      deviceId: null,
      clientEventId: deduction.clientEventId,
      createdAt: now,
    });
    notify('success', `Deduction of ₹${input.amount} applied. Original records remain untouched.`);
  };

  const recordPayment: AppDataContextValue['recordPayment'] = (input) => {
    const now = new Date().toISOString();
    const payment: Payment = {
      id: makeId('pay'),
      workerId: input.workerId,
      clientEventId: makeClientEventId(),
      amount: input.amount,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      method: input.method,
      status: 'recorded',
      paidAt: now,
    };
    setPayments((prev) => [payment, ...prev]);
    pushLedger({
      entityType: 'payment',
      entityId: payment.id,
      eventType: 'payment_recorded',
      payloadSummary: `worker=${input.workerId};amount=${input.amount};period=${input.periodStart}_${input.periodEnd}`,
      signedBy: 'admin',
      deviceId: null,
      clientEventId: payment.clientEventId,
      createdAt: now,
    });
    notify('success', `Payment of ₹${input.amount} recorded. Note: this marks it recorded, not actually disbursed.`);
  };

  // -------------------------------------------------------------------------
  // Disputes & conflicts
  // -------------------------------------------------------------------------
  const raiseDispute: AppDataContextValue['raiseDispute'] = (input) => {
    const dispute: Dispute = {
      id: makeId('dsp'),
      workerId: input.workerId,
      relatedEntryId: input.relatedEntryId,
      description: input.description,
      status: 'open',
      resolvedBy: null,
      resolutionNotes: null,
      raisedAt: new Date().toISOString(),
      resolvedAt: null,
    };
    setDisputes((prev) => [dispute, ...prev]);
    notify('success', 'Dispute raised. Your supervisor and admin can now see it — the original entry stays unchanged.');
  };

  const resolveDispute: AppDataContextValue['resolveDispute'] = (id, resolvedBy, resolutionNotes) => {
    setDisputes((prev) =>
      prev.map((d) =>
        d.id === id ? { ...d, status: 'resolved', resolvedBy, resolutionNotes, resolvedAt: new Date().toISOString() } : d,
      ),
    );
    pushLedger({
      entityType: 'dispute_resolution',
      entityId: id,
      eventType: 'dispute_resolved',
      payloadSummary: `dispute=${id};notes=${resolutionNotes}`,
      signedBy: resolvedBy,
      deviceId: null,
      clientEventId: null,
      createdAt: new Date().toISOString(),
    });
    notify('success', 'Dispute marked resolved.');
  };

  const resolveConflict: AppDataContextValue['resolveConflict'] = (id, chosenEventId, resolvedBy, notes) => {
    setConflicts((prev) =>
      prev.map((c) =>
        c.id === id
          ? { ...c, status: 'resolved', resolution: { chosenEventId, resolvedBy, resolvedAt: new Date().toISOString(), notes } }
          : c,
      ),
    );
    pushLedger({
      entityType: 'conflict_resolution',
      entityId: id,
      eventType: 'conflict_resolved',
      payloadSummary: `conflict=${id};chosen=${chosenEventId};notes=${notes}`,
      signedBy: resolvedBy,
      deviceId: null,
      clientEventId: null,
      createdAt: new Date().toISOString(),
    });
    notify('success', 'Conflict resolved. Both original events remain visible in the ledger.');
  };

  // -------------------------------------------------------------------------
  // Sync / offline outbox
  // -------------------------------------------------------------------------
  const queueOfflineAction: AppDataContextValue['queueOfflineAction'] = (item) => {
    const newItem: OutboxItem = {
      ...item,
      id: makeId('out'),
      status: 'pending',
      createdAt: new Date().toISOString(),
    };
    addOutboxItem(newItem).then(refreshOutbox);
  };

  const syncNow: AppDataContextValue['syncNow'] = async () => {
    if (!isOnline) {
      notify('error', 'Cannot sync while offline. Reconnect first.');
      return;
    }
    setIsSyncing(true);
    const result = await runSync();
    await refreshOutbox();
    setIsSyncing(false);
    if (result.attempted === 0) {
      notify('info', 'Nothing to sync — everything is already up to date.');
    } else {
      notify(
        result.failed.length > 0 ? 'warning' : 'success',
        `Sync complete: ${result.synced.length} synced${result.failed.length ? `, ${result.failed.length} failed` : ''}.`,
      );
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
      wageStatements,
      disputes,
      conflicts,
      ledgerEntries,
      outbox,
      isSyncing,
      addWorker,
      updateWorker,
      setWorkerActive,
      addSite,
      addWagePolicy,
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
    [workers, sites, wagePolicies, attendanceEvents, pieceRateEntries, overtimeEntries, advances, deductions, payments, wageStatements, disputes, conflicts, ledgerEntries, outbox, isSyncing, isOnline],
  );

  return <AppDataContext.Provider value={value}>{children}</AppDataContext.Provider>;
}

export function useAppData(): AppDataContextValue {
  const ctx = useContext(AppDataContext);
  if (!ctx) throw new Error('useAppData must be used within AppDataProvider');
  return ctx;
}

// re-export db helper for components that want raw Dexie access (rare)
export { db };
