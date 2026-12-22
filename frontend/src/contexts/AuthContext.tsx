import React, { createContext, useContext, useEffect, useState } from 'react';
import type { NotificationPreferences, Role, User } from '../types';
import * as authApi from '../lib/api/auth';
import { mapUser } from '../lib/mappers';
import { setTokens, clearTokens, getAccessToken, onSessionExpired } from '../lib/tokenStore';
import { ApiError } from '../lib/apiClient';
import { ensureDeviceRegistered } from '../lib/device';

interface AuthContextValue {
  user: User | null;
  /** True while restoring a session from a previously-stored token on page load. */
  isLoading: boolean;
  login: (role: Role, phone: string, password: string) => Promise<{ success: boolean; message: string }>;
  logout: () => void;
  /**
   * Self-service profile edit. The real backend has no self-service
   * "update my name" or preferences endpoint (only admin can PATCH a
   * worker's name, and there's no language/notification-preference column
   * at all) — these edits are intentionally kept local to this browser
   * session, layered on top of the real server-fetched user.
   */
  updateProfile: (patch: { name?: string; language?: User['language']; notificationPreferences?: NotificationPreferences }) => void;
  /**
   * The backend does not expose a PIN/password-change endpoint yet (see
   * integration report). This updates the local overlay only — it does not
   * change what you must type to log in next time.
   */
  changePin: (currentPin: string, newPin: string) => { success: boolean; message: string };
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const PROFILE_OVERLAY_KEY = 'karmic.session.profileOverlay';

type ProfileOverlay = Partial<Pick<User, 'name' | 'language' | 'notificationPreferences'>>;

function loadOverlay(): ProfileOverlay {
  try {
    const raw = sessionStorage.getItem(PROFILE_OVERLAY_KEY);
    return raw ? (JSON.parse(raw) as ProfileOverlay) : {};
  } catch {
    return {};
  }
}

function saveOverlay(overlay: ProfileOverlay) {
  sessionStorage.setItem(PROFILE_OVERLAY_KEY, JSON.stringify(overlay));
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [baseUser, setBaseUser] = useState<User | null>(null);
  const [overlay, setOverlay] = useState<ProfileOverlay>(loadOverlay);
  // Only the "there's a stored token to verify" case needs an async check;
  // the common logged-out case can resolve synchronously on first render.
  const [isLoading, setIsLoading] = useState<boolean>(() => !!getAccessToken());

  const user = baseUser ? { ...baseUser, ...overlay } : null;

  // Restore a session on page load if a previously-issued access token is
  // still present (survives reloads within the same tab via sessionStorage).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!getAccessToken()) {
        setIsLoading(false);
        return;
      }
      try {
        const me = await authApi.me();
        if (!cancelled) setBaseUser(mapUser(me));
      } catch {
        clearTokens();
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // If apiClient fails to refresh an expired access token, it calls this —
  // clear the session so ProtectedRoute sends the user back to /login.
  useEffect(() => onSessionExpired(() => setBaseUser(null)), []);

  const login: AuthContextValue['login'] = async (role, phone, password) => {
    try {
      const token = await authApi.login(phone.trim(), password.trim());
      if (token.user.role !== role) {
        return { success: false, message: `No ${role} account found with that phone number.` };
      }
      setTokens({ accessToken: token.access_token, refreshToken: token.refresh_token });
      setBaseUser(mapUser(token.user));
      setOverlay({});
      saveOverlay({});
      // Best-effort: register this browser as a sync device. Failure here
      // must never block sign-in — offline sync will simply retry registration later.
      ensureDeviceRegistered(token.user.id).catch(() => undefined);
      return { success: true, message: `Welcome back, ${token.user.name.split(' ')[0]}.` };
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) return { success: false, message: 'Incorrect phone number or password.' };
        if (err.status === 403) return { success: false, message: 'This account has been deactivated. Contact your admin.' };
        if (err.isNetworkError) return { success: false, message: 'Cannot reach the server. Check your connection and try again.' };
        return { success: false, message: err.message };
      }
      return { success: false, message: 'Something went wrong. Please try again.' };
    }
  };

  const logout = () => {
    clearTokens();
    setBaseUser(null);
    setOverlay({});
    saveOverlay({});
  };

  const updateProfile: AuthContextValue['updateProfile'] = (patch) => {
    setOverlay((prev) => {
      const next = { ...prev, ...patch };
      saveOverlay(next);
      return next;
    });
  };

  const changePin: AuthContextValue['changePin'] = (_currentPin, _newPin) => {
    // No backend endpoint exists yet for self-service password/PIN changes
    // (see integration report's "remaining issues"). Nothing is persisted
    // server-side; this intentionally does not claim a real security change.
    return {
      success: false,
      message: 'PIN changes are not yet supported by the server — contact your admin to reset your password.',
    };
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, login, logout, updateProfile, changePin }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
