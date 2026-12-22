import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import AdvancesDeductions from '../pages/admin/AdvancesDeductions';

const addAdvance = vi.fn();
const addDeduction = vi.fn();

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({ user: { id: 'admin-1', name: 'Admin' } }),
}));
vi.mock('../contexts/AppDataContext', () => ({
  useAppData: () => ({
    workers: [
      { id: 'w1', name: 'Asha Worker', role: 'worker', active: true },
      { id: 'w2', name: 'Bala Worker', role: 'worker', active: true },
    ],
    advances: [
      { id: 'adv-1', workerId: 'w1', amount: 1000, outstandingBalance: 500, reason: 'Festival', givenOn: '2026-12-01' },
      { id: 'adv-2', workerId: 'w2', amount: 400, outstandingBalance: 300, reason: 'Medical', givenOn: '2026-12-05' },
    ],
    deductions: [],
    addAdvance,
    addDeduction,
  }),
}));

function openDeductionDialog() {
  render(<AdvancesDeductions />);
  fireEvent.click(screen.getByRole('tab', { name: /deductions/i }));
  fireEvent.click(screen.getByRole('button', { name: /add deduction/i }));
  return screen.getByRole('dialog');
}

describe('AdvancesDeductions', () => {
  beforeEach(() => {
    addAdvance.mockReset();
    addDeduction.mockReset();
    addAdvance.mockResolvedValue(true);
    addDeduction.mockResolvedValue(true);
    // 04:15 local on 22 Dec: the UTC date is still 21 Dec here.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 22, 4, 15, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('defaults the deduction date to today (local) and forbids future dates', () => {
    const dialog = openDeductionDialog();
    const applied = within(dialog).getByLabelText(/applied on/i);
    expect(applied).toHaveValue('2026-12-22');
    expect(applied).toHaveAttribute('max', '2026-12-22');
  });

  it('only offers the chosen worker\'s open advances for recovery', () => {
    const dialog = openDeductionDialog();
    const linked = within(dialog).getByLabelText(/link to an advance/i);

    // First worker (Asha) is preselected: only her advance is listed.
    expect(within(linked).getByText(/500\.00 outstanding/)).toBeInTheDocument();
    expect(within(linked).queryByText(/300\.00 outstanding/)).not.toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText(/^worker$/i), { target: { value: 'w2' } });
    expect(within(linked).getByText(/300\.00 outstanding/)).toBeInTheDocument();
    expect(within(linked).queryByText(/500\.00 outstanding/)).not.toBeInTheDocument();
  });

  it('refuses a recovery larger than the advance balance before calling the server', async () => {
    const dialog = openDeductionDialog();
    fireEvent.change(within(dialog).getByLabelText(/link to an advance/i), { target: { value: 'adv-1' } });
    fireEvent.input(within(dialog).getByLabelText(/amount/i), { target: { value: '800' } });
    fireEvent.input(within(dialog).getByLabelText(/reason/i), { target: { value: 'Instalment' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /apply deduction/i }));

    expect(await within(dialog).findByText(/cannot exceed the advance.s outstanding/i)).toBeInTheDocument();
    expect(addDeduction).not.toHaveBeenCalled();
  });

  it('submits a valid linked deduction with its explicit date and closes the dialog', async () => {
    const dialog = openDeductionDialog();
    fireEvent.change(within(dialog).getByLabelText(/link to an advance/i), { target: { value: 'adv-1' } });
    fireEvent.input(within(dialog).getByLabelText(/amount/i), { target: { value: '200' } });
    fireEvent.input(within(dialog).getByLabelText(/reason/i), { target: { value: 'Instalment' } });
    fireEvent.input(within(dialog).getByLabelText(/applied on/i), { target: { value: '2026-12-20' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /apply deduction/i }));

    await waitFor(() =>
      expect(addDeduction).toHaveBeenCalledWith({
        workerId: 'w1',
        linkedAdvanceId: 'adv-1',
        amount: 200,
        reason: 'Instalment',
        appliedOn: '2026-12-20',
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('keeps the dialog open when the server rejects the deduction', async () => {
    addDeduction.mockResolvedValue(false);
    const dialog = openDeductionDialog();
    fireEvent.input(within(dialog).getByLabelText(/amount/i), { target: { value: '50' } });
    fireEvent.input(within(dialog).getByLabelText(/reason/i), { target: { value: 'Late arrival' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /apply deduction/i }));

    await waitFor(() => expect(addDeduction).toHaveBeenCalled());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('records an advance on the chosen date, attributed to the signed-in admin', async () => {
    render(<AdvancesDeductions />);
    fireEvent.click(screen.getByRole('tab', { name: /advances/i }));
    fireEvent.click(screen.getByRole('button', { name: /add advance/i }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText(/given on/i)).toHaveValue('2026-12-22');

    fireEvent.input(within(dialog).getByLabelText(/amount/i), { target: { value: '750' } });
    fireEvent.input(within(dialog).getByLabelText(/reason/i), { target: { value: 'Rent' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /give advance/i }));

    await waitFor(() =>
      expect(addAdvance).toHaveBeenCalledWith({
        workerId: 'w1',
        amount: 750,
        reason: 'Rent',
        givenOn: '2026-12-22',
        approvedBy: 'admin-1',
      }),
    );
  });
});
