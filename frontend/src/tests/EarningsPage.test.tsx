import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import EarningsPage from '../pages/worker/EarningsPage';
import { ApiError } from '../lib/apiClient';

const getWageStatement = vi.fn();
let dataVersion = 1;
let deductions: Array<Record<string, unknown>> = [];

vi.mock('../lib/api/wages', () => ({
  getWageStatement: (...args: unknown[]) => getWageStatement(...args),
}));
vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'worker-1', name: 'Asha Worker' } }),
}));
vi.mock('../contexts/AppDataContext', () => ({
  useAppData: () => ({ deductions, dataVersion }),
}));
vi.mock('../components/charts/DistributionPieChart', () => ({
  default: () => <div data-testid="pie-chart" />,
}));

function wire(overrides: Record<string, unknown> = {}) {
  return {
    id: 'statement-1',
    worker_id: 'worker-1',
    period_start: '2026-12-01',
    period_end: '2026-12-22',
    days_present: 3,
    days_absent: 1,
    gross: '1500.00',
    overtime_pay: '0.00',
    piece_rate_pay: '0.00',
    advances_recovered: '0.00',
    deductions_total: '120.00',
    net: '1380.00',
    generated_at: '2026-12-21T22:30:00',
    policy_snapshot_ref: 'daily:policy-1',
    ...overrides,
  };
}

beforeEach(() => {
  // 04:15 local on 22 Dec: the window where the UTC date is still 21 Dec.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 22, 4, 15, 0));
  getWageStatement.mockReset();
  getWageStatement.mockResolvedValue(wire());
  dataVersion = 1;
  deductions = [];
});

afterEach(() => {
  vi.useRealTimers();
});

describe('EarningsPage', () => {
  it('requests this month from the 1st through today (local date) and shows the server figures', async () => {
    render(<EarningsPage />);

    await waitFor(() => expect(getWageStatement).toHaveBeenCalledWith('worker-1', '2026-12-01', '2026-12-22'));
    expect((await screen.findAllByText(/1,380\.00/)).length).toBeGreaterThan(0);
    expect(screen.getByText(/december 2026 \(so far\)/i)).toBeInTheDocument();
    expect(screen.getByText('Days present').nextSibling).toHaveTextContent('3');
  });

  it('lists the deductions behind the totals, for this worker and this period only', async () => {
    deductions = [
      { id: 'd1', workerId: 'worker-1', amount: 120, reason: 'Tools damaged', appliedOn: '2026-12-22', linkedAdvanceId: null },
      { id: 'd2', workerId: 'worker-1', amount: 300, reason: 'Advance instalment', appliedOn: '2026-12-10', linkedAdvanceId: 'adv-1' },
      { id: 'd3', workerId: 'worker-1', amount: 50, reason: 'Last month fine', appliedOn: '2026-11-30', linkedAdvanceId: null },
      { id: 'd4', workerId: 'someone-else', amount: 70, reason: 'Not mine', appliedOn: '2026-12-22', linkedAdvanceId: null },
    ];
    render(<EarningsPage />);
    await screen.findAllByText(/1,380\.00/);

    expect(screen.getByText('Tools damaged')).toBeInTheDocument();
    expect(screen.getByText('Advance instalment')).toBeInTheDocument();
    expect(screen.queryByText('Last month fine')).not.toBeInTheDocument();
    expect(screen.queryByText('Not mine')).not.toBeInTheDocument();
  });

  it('refetches the statement whenever the app data reloads, so it never goes stale', async () => {
    const { rerender } = render(<EarningsPage />);
    await screen.findAllByText(/1,380\.00/);
    expect(getWageStatement).toHaveBeenCalledTimes(1);

    // A deduction was recorded elsewhere; the app reloaded its data.
    dataVersion = 2;
    getWageStatement.mockResolvedValue(wire({ deductions_total: '620.00', net: '880.00' }));
    rerender(<EarningsPage />);

    expect((await screen.findAllByText(/880\.00/)).length).toBeGreaterThan(0);
    expect(getWageStatement).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/1,380\.00/)).not.toBeInTheDocument();
  });

  it('loads the previous full month when another period is picked', async () => {
    render(<EarningsPage />);
    await screen.findAllByText(/1,380\.00/);

    getWageStatement.mockResolvedValue(wire({ period_start: '2026-11-01', period_end: '2026-11-30', net: '900.00' }));
    fireEvent.change(screen.getByLabelText(/pay period/i), { target: { value: '2026-11' } });

    await waitFor(() => expect(getWageStatement).toHaveBeenLastCalledWith('worker-1', '2026-11-01', '2026-11-30'));
    expect((await screen.findAllByText(/900\.00/)).length).toBeGreaterThan(0);
  });

  it('shows the error and a retry instead of fabricating figures when the server fails', async () => {
    getWageStatement.mockReset();
    getWageStatement.mockRejectedValueOnce(new ApiError('The wage engine is unavailable', 500));
    getWageStatement.mockResolvedValue(wire());
    render(<EarningsPage />);

    expect(await screen.findByText(/couldn.t load your earnings/i)).toBeInTheDocument();
    expect(screen.getByText(/wage engine is unavailable/i)).toBeInTheDocument();
    expect(screen.queryByText(/1,380\.00/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect((await screen.findAllByText(/1,380\.00/)).length).toBeGreaterThan(0);
  });

  it('explains a negative balance when deductions exceed earnings', async () => {
    getWageStatement.mockResolvedValue(
      wire({ days_present: 0, gross: '0.00', deductions_total: '250.00', net: '-250.00' }),
    );
    render(<EarningsPage />);
    expect(await screen.findByText(/higher than your earnings/i)).toBeInTheDocument();
  });

  it('tells the worker when attendance exists but no wage policy applies', async () => {
    getWageStatement.mockResolvedValue(
      wire({ days_present: 2, gross: '0.00', net: '0.00', deductions_total: '0.00', policy_snapshot_ref: null }),
    );
    render(<EarningsPage />);
    expect(await screen.findByText(/no daily wage policy applies/i)).toBeInTheDocument();
  });
});
