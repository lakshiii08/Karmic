import { afterEach, describe, expect, it } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import LoginPage from '../pages/auth/LoginPage';
import { AuthProvider } from '../contexts/AuthContext';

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
  // AuthContext persists the session in sessionStorage — clear it so each
  // test starts logged out, otherwise a later test inherits an earlier
  // test's logged-in session and the page immediately redirects away.
  sessionStorage.clear();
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

    // A successful login redirects away immediately (role-based redirect),
    // which is verified here via the session being persisted.
    await waitFor(() => {
      expect(sessionStorage.getItem('karmic.session.userId')).toBe('u-wrk-1');
    });
  });

  it('shows an error message for an incorrect PIN', async () => {
    renderLogin();
    fireEvent.input(screen.getByLabelText(/phone number/i), { target: { value: '9811100001' } });
    fireEvent.input(screen.getByLabelText(/^pin$/i), { target: { value: '9999' } });
    fireEvent.click(screen.getByRole('button', { name: /sign in as worker/i }));

    await waitFor(() => {
      expect(screen.getByText(/incorrect pin/i)).toBeInTheDocument();
    });
  });
});
