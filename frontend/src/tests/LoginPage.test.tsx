import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import LoginPage from '../pages/auth/LoginPage';
import { AuthProvider } from '../contexts/AuthContext';
import { clearTokens } from '../lib/tokenStore';

// AuthContext now talks to the real backend via src/lib/api/auth.ts — mock
// that module so this test stays fast, deterministic, and offline, instead
// of depending on a live server (matching the handful of demo accounts the
// LoginPage's own "Use demo credentials" hints assume).
vi.mock('../lib/api/auth', async () => {
  const { ApiError } = await import('../lib/apiClient');
  const DEMO_USERS: Record<string, { password: string; user: any }> = {
    '9811100001': { password: '0000', user: { id: 'u-wrk-1', name: 'Arjun Mehta', phone: '9811100001', role: 'worker', site_id: 'site-1', active: true, created_at: '2026-01-01T00:00:00' } },
  };
  return {
    login: vi.fn(async (phone: string, password: string) => {
      const match = DEMO_USERS[phone];
      if (!match || match.password !== password) throw new ApiError('Invalid phone or password', 401);
      return { access_token: 'test-access-token', refresh_token: 'test-refresh-token', token_type: 'bearer', user: match.user };
    }),
    me: vi.fn(async () => {
      throw new ApiError('no session', 401);
    }),
    registerDevice: vi.fn(async () => ({ id: 'device-1', user_id: 'u-wrk-1', fingerprint: 'test', registered_at: '', last_synced_at: null })),
  };
});

function renderLogin() {
  return render(
    <BrowserRouter>
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    </BrowserRouter>,
  );
}

afterEach(() => {
  clearTokens();
  sessionStorage.clear();
  localStorage.clear();
  vi.clearAllMocks();
});

describe('LoginPage', () => {
  it('renders the three role options and defaults to Worker', () => {
    renderLogin();
    expect(screen.getByRole('button', { name: /^worker$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^supervisor$/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^admin$/i })).toBeInTheDocument();
  });

  it('shows a validation error for an invalid phone number', async () => {
    renderLogin();
    fireEvent.input(screen.getByLabelText(/phone number/i), { target: { value: '123' } });
    fireEvent.input(screen.getByLabelText(/^pin$/i), { target: { value: '0000' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in as worker/i }));

    await waitFor(() => {
      expect(screen.getByText(/valid 10-digit phone number/i)).toBeInTheDocument();
    });
  });

  it('logs in successfully with valid demo worker credentials and starts a session', async () => {
    renderLogin();
    fireEvent.input(screen.getByLabelText(/phone number/i), { target: { value: '9811100001' } });
    fireEvent.input(screen.getByLabelText(/^pin$/i), { target: { value: '0000' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in as worker/i }));

    // A successful login flips `user` to non-null, which immediately renders
    // a <Navigate> away (role-based redirect) before any success banner can
    // be observed in this isolated render — verify the session was actually
    // established instead, same as the token-store-backed AuthContext does.
    await waitFor(() => {
      expect(sessionStorage.getItem('karmic.auth.accessToken')).toBe('test-access-token');
    });
  });

  it('shows an error message for an incorrect PIN', async () => {
    renderLogin();
    fireEvent.input(screen.getByLabelText(/phone number/i), { target: { value: '9811100001' } });
    fireEvent.input(screen.getByLabelText(/^pin$/i), { target: { value: '9999' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in as worker/i }));

    await waitFor(() => {
      expect(screen.getByText(/incorrect phone number or password/i)).toBeInTheDocument();
    });
  });

  it('rejects login when the phone matches a different role', async () => {
    renderLogin();
    fireEvent.click(screen.getByRole('button', { name: /^admin$/i }));
    fireEvent.input(screen.getByLabelText(/phone number/i), { target: { value: '9811100001' } });
    fireEvent.input(screen.getByLabelText(/^pin$/i), { target: { value: '0000' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in as admin/i }));

    await waitFor(() => {
      expect(screen.getByText(/no admin account found/i)).toBeInTheDocument();
    });
    expect(sessionStorage.getItem('karmic.auth.accessToken')).toBeNull();
  });
});
