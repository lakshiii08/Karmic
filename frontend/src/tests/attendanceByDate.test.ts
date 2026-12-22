import { describe, expect, it } from 'vitest';
import { countStatuses, groupAttendanceByDate, isStatusEvent, statusByWorkerOn } from '../utils/attendanceByDate';
import type { AttendanceEvent } from '../types';

let counter = 0;
function event(overrides: Partial<AttendanceEvent>): AttendanceEvent {
  counter += 1;
  return {
    id: `e${counter}`,
    workerId: 'w1',
    siteId: 's1',
    recordedBy: 'sup',
    deviceId: 'd1',
    clientEventId: `c${counter}`,
    eventType: 'check_in',
    deviceTimestamp: '2026-12-22T08:00:00',
    serverReceivedAt: null,
    syncStatus: 'synced',
    ...overrides,
  };
}

describe('groupAttendanceByDate', () => {
  it('returns one row per worker and date, newest date first', () => {
    const days = groupAttendanceByDate([
      event({ deviceTimestamp: '2026-12-20T09:00:00', eventType: 'absent' }),
      event({ deviceTimestamp: '2026-12-22T08:00:00', eventType: 'check_in' }),
      event({ deviceTimestamp: '2026-12-21T12:00:00', eventType: 'half_day' }),
    ]);
    expect(days.map((d) => d.date)).toEqual(['2026-12-22', '2026-12-21', '2026-12-20']);
    expect(days.map((d) => d.status?.eventType)).toEqual(['check_in', 'half_day', 'absent']);
  });

  it('treats an acknowledgement as a receipt for the date, never as its status', () => {
    const [day] = groupAttendanceByDate([
      event({ deviceTimestamp: '2026-12-22T08:00:00', eventType: 'check_in' }),
      event({ deviceTimestamp: '2026-12-22T18:30:00', eventType: 'ack' }),
    ]);
    expect(day.status?.eventType).toBe('check_in');
    expect(day.acknowledged).toBe(true);
    expect(day.events).toHaveLength(2);
  });

  it('has no status when only an acknowledgement exists for the date', () => {
    const [day] = groupAttendanceByDate([event({ deviceTimestamp: '2026-12-22T18:30:00', eventType: 'ack' })]);
    expect(day.status).toBeNull();
    expect(day.acknowledged).toBe(true);
  });

  it('prefers a synced status over a pending one on the same date', () => {
    const [day] = groupAttendanceByDate([
      event({ eventType: 'absent', syncStatus: 'pending', deviceTimestamp: '2026-12-22T10:00:00' }),
      event({ eventType: 'check_in', syncStatus: 'synced', deviceTimestamp: '2026-12-22T08:00:00' }),
    ]);
    expect(day.status?.eventType).toBe('check_in');
  });

  it('keeps different workers on the same date separate', () => {
    const days = groupAttendanceByDate([
      event({ workerId: 'w1', eventType: 'check_in' }),
      event({ workerId: 'w2', eventType: 'absent' }),
    ]);
    expect(days).toHaveLength(2);
    expect(new Set(days.map((d) => d.workerId))).toEqual(new Set(['w1', 'w2']));
  });

  it('files an event under the date in its local timestamp, even late in the evening', () => {
    const [day] = groupAttendanceByDate([event({ deviceTimestamp: '2026-12-22T23:59:59' })]);
    expect(day.date).toBe('2026-12-22');
  });
});

describe('statusByWorkerOn', () => {
  it('maps each worker to the status recorded on the chosen date only', () => {
    const events = [
      event({ workerId: 'w1', eventType: 'check_in', deviceTimestamp: '2026-12-22T08:00:00' }),
      event({ workerId: 'w1', eventType: 'ack', deviceTimestamp: '2026-12-22T19:00:00' }),
      event({ workerId: 'w2', eventType: 'absent', deviceTimestamp: '2026-12-21T12:00:00' }),
      event({ workerId: 'w3', eventType: 'ack', deviceTimestamp: '2026-12-22T19:00:00' }),
    ];
    const onToday = statusByWorkerOn(events, '2026-12-22');
    expect(onToday.get('w1')?.eventType).toBe('check_in');
    expect(onToday.has('w2')).toBe(false);
    expect(onToday.has('w3')).toBe(false); // an ack alone is not a status
    expect(statusByWorkerOn(events, '2026-12-21').get('w2')?.eventType).toBe('absent');
  });
});

describe('countStatuses / isStatusEvent', () => {
  it('counts each status category', () => {
    const counts = countStatuses([
      event({ eventType: 'check_in' }),
      event({ eventType: 'check_in' }),
      event({ eventType: 'half_day' }),
      event({ eventType: 'absent' }),
      event({ eventType: 'leave' }),
    ]);
    expect(counts).toEqual({ check_in: 2, half_day: 1, absent: 1, leave: 1 });
  });

  it('recognises status events', () => {
    expect(isStatusEvent(event({ eventType: 'check_in' }))).toBe(true);
    expect(isStatusEvent(event({ eventType: 'ack' }))).toBe(false);
    expect(isStatusEvent(event({ eventType: 'check_out' }))).toBe(false);
  });
});
