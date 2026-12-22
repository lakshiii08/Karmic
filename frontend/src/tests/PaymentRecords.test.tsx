import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import PaymentRecords from '../pages/admin/PaymentRecords';

const recordPayment = vi.fn();

vi.mock('../contexts/AppDataContext', () => ({
  useAppData: () => ({
    payments: [{ id: 'pay-1', workerId: 'missing-worker', amount: 500, periodStart: '2026-01-01', periodEnd: '2026-01-15', method: 'cash', status: 'recorded', paidAt: '2026-01-16' }],
    workers: [{ id: 'worker-1', name: 'Asha Worker', role: 'worker', active: true, avatarColor: '#000', phone: '9876543210', siteId: 'site-1', joinedOn: '2026-01-01' }],
    sites: [{ id: 'site-1', name: 'Horizon Towers' }],
    recordPayment,
  }),
}));

describe('PaymentRecords', () => {
  it('keeps unmatched payment records visible instead of dropping them', () => {
    render(<PaymentRecords />);
    expect(screen.getByText(/unknown worker/i)).toBeInTheDocument();
    expect(screen.getAllByText(/500\.00/).length).toBeGreaterThan(0);
  });

  it('keeps the form open when payment recording fails', async () => {
    recordPayment.mockResolvedValueOnce(false);
    render(<PaymentRecords />);
    fireEvent.click(screen.getByRole('button', { name: /record payment/i }));
    const dialog = screen.getByRole('dialog');
    fireEvent.input(within(dialog).getByLabelText(/amount/i), { target: { value: '100' } });
    fireEvent.input(within(dialog).getByLabelText(/period start/i), { target: { value: '2026-01-01' } });
    fireEvent.input(within(dialog).getByLabelText(/period end/i), { target: { value: '2026-01-15' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^record payment$/i }));

    await waitFor(() => expect(recordPayment).toHaveBeenCalled());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
