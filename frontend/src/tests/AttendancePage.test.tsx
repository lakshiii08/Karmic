import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import AttendancePage from '../pages/supervisor/AttendancePage';

let resolveAttendance: (() => void) | undefined;
const recordAttendance = vi.fn(
  () => new Promise<boolean>((resolve) => { resolveAttendance = () => resolve(true); }),
);
let attendanceEvents: Array<Record<string, unknown>> = [];

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'sup-1', name: 'Supervisor One', siteId: 'site-1' } }),
}));

vi.mock('../contexts/AppDataContext', () => ({
  useAppData: () => ({
    sites: [{ id: 'site-1', name: 'Horizon Towers', supervisorId: 'sup-1' }],
    workers: [{ id: 'worker-1', name: 'Asha Worker', phone: '9876543210', role: 'worker', siteId: 'site-1', active: true, avatarColor: '#000', joinedOn: '2026-01-01' }],
    attendanceEvents,
    recordAttendance,
  }),
}));

function statusEvent(overrides: Record<string, unknown>) {
  return {
    id: 'ev-1',
    workerId: 'worker-1',
    siteId: 'site-1',
    recordedBy: 'sup-1',
    deviceId: 'd1',
    clientEventId: 'c1',
    eventType: 'check_in',
    deviceTimestamp: '2026-12-22T08:00:00',
    serverReceivedAt: null,
    syncStatus: 'synced',
    ...overrides,
  };
}

describe('AttendancePage', () => {
  beforeEach(() => {
    recordAttendance.mockClear();
    attendanceEvents = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('locks a worker row while a daily attendance write is in progress', async () => {
    render(<AttendancePage />);

    fireEvent.click(screen.getByRole('button', { name: /present/i }));

    await waitFor(() => expect(screen.getByText(/saving attendance/i)).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: /present/i })).not.toBeInTheDocument();
    expect(recordAttendance).toHaveBeenCalledWith(expect.objectContaining({ workerId: 'worker-1', eventType: 'check_in' }));

    await act(async () => {
      resolveAttendance?.();
    });
  });

  describe('date-wise recording', () => {
    beforeEach(() => {
      // 04:15 local on 22 Dec, when the UTC date is still 21 Dec.
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 11, 22, 4, 15, 0));
    });

    it('starts on today (local date), records for it, and cannot move into the future', async () => {
      render(<AttendancePage />);

      expect(screen.getByLabelText(/attendance date/i)).toHaveValue('2026-12-22');
      expect(screen.getByRole('button', { name: /next day/i })).toBeDisabled();

      fireEvent.click(screen.getByRole('button', { name: /^present$/i }));
      await waitFor(() => expect(recordAttendance).toHaveBeenCalledWith(expect.objectContaining({ workDate: '2026-12-22' })));
      await act(async () => {
        resolveAttendance?.();
      });
    });

    it('records for a past date after stepping back, and says so', async () => {
      render(<AttendancePage />);

      fireEvent.click(screen.getByRole('button', { name: /previous day/i }));
      expect(screen.getByLabelText(/attendance date/i)).toHaveValue('2026-12-21');
      expect(screen.getByText(/saved against that date, not today/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /next day/i })).toBeEnabled();

      fireEvent.click(screen.getByRole('button', { name: /^absent$/i }));
      await waitFor(() =>
        expect(recordAttendance).toHaveBeenCalledWith(
          expect.objectContaining({ workerId: 'worker-1', eventType: 'absent', workDate: '2026-12-21' }),
        ),
      );
      await act(async () => {
        resolveAttendance?.();
      });
    });

    it('shows the status recorded for the selected date only', () => {
      attendanceEvents = [statusEvent({ eventType: 'check_in', deviceTimestamp: '2026-12-22T08:00:00' })];
      render(<AttendancePage />);

      // Marked today: status pill, no action buttons.
      expect(screen.queryByRole('button', { name: /^present$/i })).not.toBeInTheDocument();
      expect(screen.getByText('Synced')).toBeInTheDocument();

      // The same worker is still unmarked yesterday.
      fireEvent.click(screen.getByRole('button', { name: /previous day/i }));
      expect(screen.getByRole('button', { name: /^present$/i })).toBeInTheDocument();
    });

    it('does not mistake a worker acknowledgement for the day being marked', () => {
      attendanceEvents = [statusEvent({ eventType: 'ack', deviceTimestamp: '2026-12-22T18:00:00' })];
      render(<AttendancePage />);
      expect(screen.getByRole('button', { name: /^present$/i })).toBeInTheDocument();
    });

    it('lists every recent date with who is marked and who is missing', () => {
      attendanceEvents = [
        statusEvent({ id: 'a', eventType: 'check_in', deviceTimestamp: '2026-12-22T08:00:00' }),
        statusEvent({ id: 'b', clientEventId: 'c2', eventType: 'absent', deviceTimestamp: '2026-12-20T12:00:00' }),
      ];
      render(<AttendancePage />);
      fireEvent.click(screen.getByRole('tab', { name: /history by date/i }));

      const rows = screen.getAllByRole('group'); // one <details> per date
      expect(rows.length).toBe(14);
      expect(within(rows[0]).getByText(/today/i)).toBeInTheDocument();
      expect(within(rows[0]).getByText(/1 present/i)).toBeInTheDocument();
      expect(within(rows[1]).getByText(/no attendance recorded/i)).toBeInTheDocument();
      expect(within(rows[2]).getByText(/0 present · 0 half day · 1 absent/i)).toBeInTheDocument();
    });
  });
});
