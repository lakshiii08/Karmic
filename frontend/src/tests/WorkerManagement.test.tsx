import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import WorkerManagement from '../pages/admin/WorkerManagement';

const addWorker = vi.fn().mockResolvedValue(undefined);

vi.mock('../contexts/AppDataContext', () => ({
  useAppData: () => ({
    workers: [],
    sites: [
      { id: 'site-1', name: 'Horizon Towers', location: 'Noida', supervisorId: '', workerCount: 0, status: 'active', startedOn: '2026-01-01' },
      { id: 'site-2', name: 'Riverside Residency', location: 'Mumbai', supervisorId: '', workerCount: 0, status: 'active', startedOn: '2026-01-01' },
    ],
    addWorker,
    updateWorker: vi.fn(),
    setWorkerActive: vi.fn(),
  }),
}));

describe('WorkerManagement — add worker', () => {
  it('defaults the worksite to the first loaded site and submits', async () => {
    render(<WorkerManagement />);

    fireEvent.click(screen.getByRole('button', { name: /add worker/i }));
    fireEvent.input(screen.getByLabelText(/full name/i), { target: { value: 'New Worker' } });
    fireEvent.input(screen.getByLabelText(/phone number/i), { target: { value: '9876543210' } });

    expect((screen.getByLabelText(/worksite/i) as HTMLSelectElement).value).toBe('site-1');

    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: /^add worker$/i }));

    await waitFor(() => expect(addWorker).toHaveBeenCalledTimes(1));
    expect(addWorker.mock.calls[0][0]).toMatchObject({ name: 'New Worker', phone: '9876543210', siteId: 'site-1' });
  });
});
