import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import SettingsPage from '../pages/settings/SettingsPage';
import { AuthProvider } from '../contexts/AuthContext';
import { AppDataProvider } from '../contexts/AppDataContext';
import { OfflineProvider } from '../contexts/OfflineContext';
import { ToastProvider } from '../contexts/ToastContext';
import { setTokens, clearTokens } from '../lib/tokenStore';

// AppDataContext talks to a Dexie/IndexedDB-backed outbox (design.md §6), which jsdom
// does not implement. Settings itself never touches the offline outbox, so these are
// stubbed out purely to let AppDataProvider mount in this test environment.
vi.mock('../offline/db', () => ({
  db: {},
  getOutbox: vi.fn().mockResolvedValue([]),
  addOutboxItem: vi.fn().mockResolvedValue(undefined),
  updateOutboxStatus: vi.fn().mockResolvedValue(undefined),
  removeOutboxItem: vi.fn().mockResolvedValue(undefined),
  logSync: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../offline/syncEngine', () => ({
  runSync: vi.fn().mockResolvedValue({ attempted: 0, synced: [], failed: [], conflicts: [] }),
}));

// vi.mock(...) calls are hoisted above all other code in this file, so any
// fixture a factory needs must be declared via vi.hoisted() rather than as a
// plain top-level const (which would still be in the temporal dead zone).
const { USERS, SITE_FIXTURE, POLICY_FIXTURE } = vi.hoisted(() => {
  const users: Record<string, any> = {
    'u-wrk-1': { id: 'u-wrk-1', name: 'Arun Kumar', phone: '9811100001', role: 'worker', site_id: 'site-1', active: true, created_at: '2026-01-01T00:00:00' },
    'u-sup-1': { id: 'u-sup-1', name: 'Ramesh Yadav', phone: '9800000011', role: 'supervisor', site_id: 'site-1', active: true, created_at: '2026-01-01T00:00:00' },
    'u-adm-1': { id: 'u-adm-1', name: 'Priya Nair', phone: '9800000001', role: 'admin', site_id: null, active: true, created_at: '2026-01-01T00:00:00' },
  };
  return {
    USERS: users,
    SITE_FIXTURE: { id: 'site-1', name: 'Horizon Towers', location: 'Noida', supervisor_id: 'u-sup-1', created_at: '2026-01-01T00:00:00' },
    POLICY_FIXTURE: { id: 'wp-1', site_id: 'site-1', wage_type: 'daily', base_rate: '500.00', overtime_multiplier: '1.50', task_type: null, effective_from: '2026-01-01', effective_to: null, created_by: 'u-adm-1', created_at: '2026-01-01T00:00:00' },
  };
});

// AuthContext restores a session via GET /auth/me using whatever token is
// stored; the mock below looks the fixture up from the fake token itself
// (set via setTokens in renderAsUser) instead of hitting a real server.
vi.mock('../lib/api/auth', async () => {
  const { getAccessToken } = await import('../lib/tokenStore');
  return {
    login: vi.fn(),
    me: vi.fn(async () => {
      const token = getAccessToken();
      const id = token?.replace('token-for-', '');
      const user = id ? USERS[id] : undefined;
      if (!user) throw new Error('no session');
      return user;
    }),
    registerDevice: vi.fn(async () => ({ id: 'device-1', user_id: 'x', fingerprint: 'test', registered_at: '', last_synced_at: null })),
  };
});

vi.mock('../lib/api/admin', () => ({
  listSites: vi.fn().mockResolvedValue([SITE_FIXTURE]),
  listWorkers: vi.fn().mockResolvedValue(Object.values(USERS)),
  listWagePolicies: vi.fn().mockResolvedValue([POLICY_FIXTURE]),
  createWorker: vi.fn(),
  updateWorker: vi.fn(),
  createSite: vi.fn(),
  createWagePolicy: vi.fn(),
  getDashboard: vi.fn(),
}));
vi.mock('../lib/api/worklog', () => ({
  getAttendanceHistory: vi.fn().mockResolvedValue([]),
  getPieceRateHistory: vi.fn().mockResolvedValue([]),
  getOvertimeHistory: vi.fn().mockResolvedValue([]),
  createAttendanceEvent: vi.fn(),
  createPieceRateEntry: vi.fn(),
  createOvertimeEntry: vi.fn(),
}));
vi.mock('../lib/api/wages', () => ({
  listAdvances: vi.fn().mockResolvedValue([]),
  listDeductions: vi.fn().mockResolvedValue([]),
  listPayments: vi.fn().mockResolvedValue([]),
  getWageStatement: vi.fn(),
  createAdvance: vi.fn(),
  createDeduction: vi.fn(),
  createPayment: vi.fn(),
}));
vi.mock('../lib/api/disputes', () => ({
  listDisputes: vi.fn().mockResolvedValue([]),
  createDispute: vi.fn(),
  updateDispute: vi.fn(),
}));
vi.mock('../lib/api/ledger', () => ({
  getLedgerEntries: vi.fn().mockResolvedValue([]),
  verifyLedger: vi.fn(),
}));
vi.mock('../lib/api/sync', () => ({
  listConflicts: vi.fn().mockResolvedValue([]),
  resolveConflict: vi.fn(),
  pushSync: vi.fn(),
  pullSync: vi.fn(),
}));

function renderAsUser(userId: string) {
  setTokens({ accessToken: `token-for-${userId}`, refreshToken: `refresh-for-${userId}` });
  return render(
    <BrowserRouter>
      <ToastProvider>
        <OfflineProvider>
          <AuthProvider>
            <AppDataProvider>
              <SettingsPage />
            </AppDataProvider>
          </AuthProvider>
        </OfflineProvider>
      </ToastProvider>
    </BrowserRouter>,
  );
}

afterEach(() => {
  clearTokens();
  sessionStorage.clear();
  vi.clearAllMocks();
});

describe('SettingsPage — Worker', () => {
  it('shows profile, security and preferences, but no admin-only sections', async () => {
    renderAsUser('u-wrk-1');

    await waitFor(() => expect(screen.getByDisplayValue('Arun Kumar')).toBeInTheDocument());
    expect(screen.getByRole('heading', { name: /settings/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^profile$/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^security$/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^preferences$/i })).toBeInTheDocument();

    expect(screen.queryByText(/organization settings/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/worksites & wage policies/i)).not.toBeInTheDocument();
  });

  it('is honest that PIN changes are not yet backed by the server', async () => {
    renderAsUser('u-wrk-1');
    await waitFor(() => expect(screen.getByDisplayValue('Arun Kumar')).toBeInTheDocument());

    fireEvent.input(screen.getByLabelText(/current pin/i), { target: { value: '0000' } });
    fireEvent.input(screen.getByLabelText(/^new pin$/i), { target: { value: '7777' } });
    fireEvent.input(screen.getByLabelText(/confirm new pin/i), { target: { value: '7777' } });
    fireEvent.click(screen.getByRole('button', { name: /update pin/i }));

    await waitFor(() => {
      expect(screen.getByText(/not yet supported by the server/i)).toBeInTheDocument();
    });
  });

  it('lets a worker switch the language preference to Hindi', async () => {
    renderAsUser('u-wrk-1');
    await waitFor(() => expect(screen.getByDisplayValue('Arun Kumar')).toBeInTheDocument());

    const hindiButton = screen.getByRole('button', { name: 'हिंदी' });
    expect(hindiButton).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(hindiButton);
    expect(hindiButton).toHaveAttribute('aria-pressed', 'true');
  });

  it('lets a worker toggle a notification preference', async () => {
    renderAsUser('u-wrk-1');
    await waitFor(() => expect(screen.getByDisplayValue('Arun Kumar')).toBeInTheDocument());

    const checkbox = screen.getByRole('checkbox', { name: /attendance updates/i });
    expect(checkbox).toBeChecked();
    fireEvent.click(checkbox);
    expect(checkbox).not.toBeChecked();
  });
});

describe('SettingsPage — Supervisor', () => {
  it('shows the same self-service sections but no admin-only sections', async () => {
    renderAsUser('u-sup-1');

    await waitFor(() => expect(screen.getByDisplayValue('Ramesh Yadav')).toBeInTheDocument());
    expect(screen.getByRole('heading', { name: /^security$/i })).toBeInTheDocument();
    expect(screen.queryByText(/organization settings/i)).not.toBeInTheDocument();
  });
});

describe('SettingsPage — Admin', () => {
  it('shows organization settings and worksite/wage-policy quick links', async () => {
    renderAsUser('u-adm-1');

    await waitFor(() => expect(screen.getByDisplayValue('Priya Nair')).toBeInTheDocument());
    expect(screen.getByRole('heading', { name: /organization settings/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /worksites & wage policies/i })).toBeInTheDocument();
    expect(screen.getByText(/active worksite/i)).toBeInTheDocument();
  });

  it('lets the admin update the organization name (local-only — no backend concept of org settings)', async () => {
    renderAsUser('u-adm-1');
    await waitFor(() => expect(screen.getByDisplayValue('Priya Nair')).toBeInTheDocument());

    fireEvent.input(screen.getByLabelText(/organization name/i), { target: { value: 'Updated Org Name' } });
    fireEvent.click(screen.getByRole('button', { name: /save organization settings/i }));

    await waitFor(() => {
      expect(screen.getByText(/organization settings updated/i)).toBeInTheDocument();
    });
  });
});
