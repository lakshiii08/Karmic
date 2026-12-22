// Calendar-date helpers.
//
// KARMIC's date concepts (work date, "applied on", pay period) are LOCAL
// calendar dates. Never derive them from `toISOString()`: that is UTC, so
// between 00:00 and 05:30 in India it still returns yesterday's date and
// today's attendance, deductions and earnings land on the wrong day.
//
// Date keys are plain `YYYY-MM-DD` strings so they sort and compare
// lexicographically and travel to the API unchanged.

const pad = (n: number): string => String(n).padStart(2, '0');

/** Local calendar date of `date` as `YYYY-MM-DD`. */
export function toDateKey(date: Date = new Date()): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Today's local calendar date as `YYYY-MM-DD`. */
export function todayKey(): string {
  return toDateKey(new Date());
}

/** Parse `YYYY-MM-DD` (or the date part of a longer string) as local midnight, never UTC. */
export function parseDateKey(key: string): Date {
  const [year, month, day] = key.slice(0, 10).split('-').map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

/** Shift a date key by whole calendar days (DST-safe, uses local calendar arithmetic). */
export function addDaysToKey(key: string, days: number): string {
  const date = parseDateKey(key);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

/** Local wall-clock timestamp without a zone: `YYYY-MM-DDTHH:mm:ss`. The backend stores this as business-local time. */
export function toLocalDateTimeString(date: Date = new Date()): string {
  return `${toDateKey(date)}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/**
 * Timestamp to record an attendance mark for `dateKey`: the current time when
 * that date is today, otherwise midday so the calendar date is unambiguous.
 */
export function attendanceTimestampFor(dateKey: string, now: Date = new Date()): string {
  return dateKey === toDateKey(now) ? toLocalDateTimeString(now) : `${dateKey}T12:00:00`;
}

const HAS_ZONE = /(Z|[+-]\d{2}:?\d{2})$/i;

/**
 * Calendar date a stored timestamp belongs to. Server attendance timestamps are
 * naive business-local wall-clock strings, so their first 10 characters are
 * the work date. A string that carries an explicit zone (older queued offline
 * items) is converted to the viewer's local date instead.
 */
export function dateKeyOfTimestamp(value: string): string {
  if (value.length > 10 && value.includes('T') && HAS_ZONE.test(value)) return toDateKey(new Date(value));
  return value.slice(0, 10);
}

/**
 * The API returns server-generated times (created_at, paid_at, ...) as naive
 * UTC strings with no `Z`, which JavaScript would read as LOCAL time and shift
 * by the UTC offset. Mark them as UTC so they display in the viewer's zone.
 * Date-only values and values that already carry a zone pass through unchanged.
 */
export function asUtcInstant(value: string): string;
export function asUtcInstant(value: string | null): string | null;
export function asUtcInstant(value: string | null): string | null {
  if (!value || !value.includes('T') || HAS_ZONE.test(value)) return value;
  return `${value}Z`;
}

export function startOfMonthKey(key: string = todayKey()): string {
  return `${key.slice(0, 7)}-01`;
}

export function endOfMonthKey(key: string = todayKey()): string {
  const first = parseDateKey(startOfMonthKey(key));
  return toDateKey(new Date(first.getFullYear(), first.getMonth() + 1, 0));
}

export interface MonthPeriod {
  /** `YYYY-MM`, stable identifier for selects and cache keys. */
  key: string;
  label: string;
  /** Inclusive first day. */
  start: string;
  /** Inclusive last day: today for the current month, the last calendar day otherwise. */
  end: string;
  isCurrent: boolean;
}

/** The current month (month start through today) followed by earlier full months, newest first. */
export function recentMonthPeriods(count = 6, today: string = todayKey()): MonthPeriod[] {
  const current = parseDateKey(today);
  const formatter = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric' });
  return Array.from({ length: count }, (_, offset) => {
    const first = new Date(current.getFullYear(), current.getMonth() - offset, 1);
    const start = toDateKey(first);
    const isCurrent = offset === 0;
    return {
      key: start.slice(0, 7),
      label: isCurrent ? `${formatter.format(first)} (so far)` : formatter.format(first),
      start,
      end: isCurrent ? today : endOfMonthKey(start),
      isCurrent,
    };
  });
}

/** Format a date key (or date-only string) for display without any UTC shift. */
export function formatDateKey(key: string, options: Intl.DateTimeFormatOptions = {}): string {
  return parseDateKey(key).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', ...options });
}

/** "Today" or "Yesterday" for those two dates, otherwise null. */
export function relativeDayName(key: string, today: string = todayKey()): 'Today' | 'Yesterday' | null {
  if (key === today) return 'Today';
  if (key === addDaysToKey(today, -1)) return 'Yesterday';
  return null;
}

/** Weekday, day and month for a date key, e.g. "Tue, 22 Dec" (no year). */
export function formatDayHeading(key: string): string {
  return formatDateKey(key, { weekday: 'short', year: undefined });
}
