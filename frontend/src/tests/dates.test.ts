import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addDaysToKey,
  asUtcInstant,
  attendanceTimestampFor,
  dateKeyOfTimestamp,
  endOfMonthKey,
  formatDateKey,
  parseDateKey,
  recentMonthPeriods,
  relativeDayName,
  startOfMonthKey,
  toDateKey,
  toLocalDateTimeString,
  todayKey,
} from '../utils/dates';
import { formatDate, isoDateDaysAgo } from '../utils/formatters';

afterEach(() => {
  vi.useRealTimers();
});

describe('local calendar dates', () => {
  it('derives today from the local clock, not from UTC', () => {
    // 04:15 local on 22 Dec. In India (UTC+5:30) the UTC date is still 21 Dec,
    // which is exactly when "today" used to be wrong for attendance/deductions.
    const localMorning = new Date(2026, 11, 22, 4, 15, 0);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(localMorning);

    expect(toDateKey(localMorning)).toBe('2026-12-22');
    expect(todayKey()).toBe('2026-12-22');
    expect(isoDateDaysAgo(0)).toBe('2026-12-22');
    expect(isoDateDaysAgo(1)).toBe('2026-12-21');
    expect(isoDateDaysAgo(22)).toBe('2026-11-30');
  });

  it('parses date keys as local dates without any UTC shift', () => {
    const parsed = parseDateKey('2026-12-22');
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(11);
    expect(parsed.getDate()).toBe(22);
    expect(parsed.getHours()).toBe(0);
  });

  it('adds whole days across month, year and leap-day boundaries', () => {
    expect(addDaysToKey('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDaysToKey('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDaysToKey('2028-03-01', -1)).toBe('2028-02-29');
    expect(addDaysToKey('2026-12-22', 0)).toBe('2026-12-22');
  });

  it('formats a zone-free local timestamp for the API', () => {
    expect(toLocalDateTimeString(new Date(2026, 11, 22, 4, 5, 9))).toBe('2026-12-22T04:05:09');
  });

  it('records attendance at the current time for today and at midday for other dates', () => {
    const now = new Date(2026, 11, 22, 4, 15, 30);
    expect(attendanceTimestampFor('2026-12-22', now)).toBe('2026-12-22T04:15:30');
    expect(attendanceTimestampFor('2026-12-19', now)).toBe('2026-12-19T12:00:00');
  });

  it('formats date-only strings without shifting the day', () => {
    expect(formatDateKey('2026-12-22')).toBe('22 Dec 2026');
    expect(formatDate('2026-12-22')).toBe('22 Dec 2026');
    expect(formatDate('2026-01-01')).toBe('01 Jan 2026');
  });
});

describe('timestamps from the server', () => {
  it('takes the work date from a naive local attendance timestamp', () => {
    expect(dateKeyOfTimestamp('2026-12-22T03:45:34')).toBe('2026-12-22');
    expect(dateKeyOfTimestamp('2026-12-22')).toBe('2026-12-22');
  });

  it('converts an explicit-zone timestamp to the viewer local date', () => {
    const instant = '2026-12-21T22:45:00Z';
    expect(dateKeyOfTimestamp(instant)).toBe(toDateKey(new Date(instant)));
  });

  it('marks naive server UTC times as UTC and leaves everything else alone', () => {
    expect(asUtcInstant('2026-12-21T22:15:34')).toBe('2026-12-21T22:15:34Z');
    expect(asUtcInstant('2026-12-21T22:15:34.123456')).toBe('2026-12-21T22:15:34.123456Z');
    expect(asUtcInstant('2026-12-21T22:15:34Z')).toBe('2026-12-21T22:15:34Z');
    expect(asUtcInstant('2026-12-21T22:15:34+05:30')).toBe('2026-12-21T22:15:34+05:30');
    expect(asUtcInstant('2026-12-21')).toBe('2026-12-21');
    expect(asUtcInstant(null)).toBeNull();
  });
});

describe('pay periods', () => {
  it('finds month boundaries', () => {
    expect(startOfMonthKey('2026-12-22')).toBe('2026-12-01');
    expect(endOfMonthKey('2026-12-22')).toBe('2026-12-31');
    expect(endOfMonthKey('2026-02-10')).toBe('2026-02-28');
    expect(endOfMonthKey('2028-02-10')).toBe('2028-02-29');
  });

  it('puts today inside the current period and uses full months before it', () => {
    const periods = recentMonthPeriods(3, '2026-12-22');
    expect(periods.map((p) => p.key)).toEqual(['2026-12', '2026-11', '2026-10']);
    expect(periods[0]).toMatchObject({ start: '2026-12-01', end: '2026-12-22', isCurrent: true });
    expect(periods[0].label).toMatch(/so far/i);
    expect(periods[1]).toMatchObject({ start: '2026-11-01', end: '2026-11-30', isCurrent: false });
    expect(periods[2]).toMatchObject({ start: '2026-10-01', end: '2026-10-31', isCurrent: false });
  });

  it('rolls back across a year boundary', () => {
    const periods = recentMonthPeriods(2, '2026-01-15');
    expect(periods[1]).toMatchObject({ key: '2025-12', start: '2025-12-01', end: '2025-12-31' });
  });

  it('names only today and yesterday', () => {
    expect(relativeDayName('2026-12-22', '2026-12-22')).toBe('Today');
    expect(relativeDayName('2026-12-21', '2026-12-22')).toBe('Yesterday');
    expect(relativeDayName('2026-12-20', '2026-12-22')).toBeNull();
  });
});
