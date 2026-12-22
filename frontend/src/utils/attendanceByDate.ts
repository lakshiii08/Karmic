// Attendance is a per-calendar-date record: one status (present, half day,
// absent, leave) per worker per date, plus optional follow-up events such as
// the worker's acknowledgement. These helpers turn the flat event stream into
// that date-wise view. They only group and count recorded facts; wage figures
// always come from the backend.

import type { AttendanceEvent, AttendanceEventType } from '../types';
import { dateKeyOfTimestamp } from './dates';

/** Event types that record what happened on a date (the server allows one per worker per date). */
export const STATUS_EVENT_TYPES: ReadonlySet<AttendanceEventType> = new Set<AttendanceEventType>([
  'check_in',
  'half_day',
  'absent',
  'leave',
]);

export function isStatusEvent(event: AttendanceEvent): boolean {
  return STATUS_EVENT_TYPES.has(event.eventType);
}

export interface DayAttendance {
  /** Local calendar date, `YYYY-MM-DD`. */
  date: string;
  workerId: string;
  /** The status recorded for the date, or null if only follow-up events exist. */
  status: AttendanceEvent | null;
  /** True when the worker has acknowledged the date's entry. */
  acknowledged: boolean;
  /** Every event on the date, newest first. */
  events: AttendanceEvent[];
}

function newestFirst(a: AttendanceEvent, b: AttendanceEvent): number {
  return a.deviceTimestamp < b.deviceTimestamp ? 1 : a.deviceTimestamp > b.deviceTimestamp ? -1 : 0;
}

/** Pick the date's status: a recorded (synced) one beats a pending one, then the latest wins. */
function pickStatus(events: AttendanceEvent[]): AttendanceEvent | null {
  const statuses = events.filter(isStatusEvent);
  if (statuses.length === 0) return null;
  const synced = statuses.filter((e) => e.syncStatus === 'synced');
  return [...(synced.length > 0 ? synced : statuses)].sort(newestFirst)[0];
}

/** One entry per (worker, date), newest date first. Pass one worker's events for a personal timeline. */
export function groupAttendanceByDate(events: AttendanceEvent[]): DayAttendance[] {
  const buckets = new Map<string, AttendanceEvent[]>();
  for (const event of events) {
    const key = `${event.workerId}|${dateKeyOfTimestamp(event.deviceTimestamp)}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(event);
    else buckets.set(key, [event]);
  }

  return [...buckets.entries()]
    .map(([key, dayEvents]): DayAttendance => {
      const [workerId, date] = key.split('|');
      const sorted = [...dayEvents].sort(newestFirst);
      return {
        date,
        workerId,
        status: pickStatus(sorted),
        acknowledged: sorted.some((e) => e.eventType === 'ack'),
        events: sorted,
      };
    })
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.workerId.localeCompare(b.workerId)));
}

/** The status record for each worker on one date, keyed by worker id. */
export function statusByWorkerOn(events: AttendanceEvent[], date: string): Map<string, AttendanceEvent> {
  const onDate = events.filter((e) => dateKeyOfTimestamp(e.deviceTimestamp) === date);
  const byWorker = new Map<string, AttendanceEvent[]>();
  for (const event of onDate) {
    const bucket = byWorker.get(event.workerId);
    if (bucket) bucket.push(event);
    else byWorker.set(event.workerId, [event]);
  }
  const result = new Map<string, AttendanceEvent>();
  for (const [workerId, workerEvents] of byWorker) {
    const status = pickStatus(workerEvents);
    if (status) result.set(workerId, status);
  }
  return result;
}

export interface StatusCounts {
  check_in: number;
  half_day: number;
  absent: number;
  leave: number;
}

/** How many of the given statuses fall into each category. */
export function countStatuses(statuses: Iterable<AttendanceEvent>): StatusCounts {
  const counts: StatusCounts = { check_in: 0, half_day: 0, absent: 0, leave: 0 };
  for (const status of statuses) {
    if (status.eventType in counts) counts[status.eventType as keyof StatusCounts] += 1;
  }
  return counts;
}
