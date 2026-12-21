import React, { createContext, useContext, useState } from 'react';
import type { Role, User } from '../types';
import { allUsers } from '../data/mockData';

interface AuthContextValue {
  user: User | null;
  login: (role: Role, phone: string, pin: string) => { success: boolean; message: string };
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const SESSION_KEY = 'karmic.session.userId';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(() => {
    const storedId = sessionStorage.getItem(SESSION_KEY);
    if (!storedId) return null;
    return allUsers.find((u) => u.id === storedId) ?? null;
  });

  const login: AuthContextValue['login'] = (role, phone, pin) => {
    const candidate = allUsers.find((u) => u.role === role && u.phone === phone.trim());

    if (!candidate) {
      return { success: false, message: 'No account found with that phone number for this role.' };
    }
    if (!candidate.active) {
      return { success: false, message: 'This account has been deactivated. Contact your admin.' };
    }
    if (candidate.pin !== pin.trim()) {
      return { success: false, message: 'Incorrect PIN. Please try again.' };
    }

    setUser(candidate);
    sessionStorage.setItem(SESSION_KEY, candidate.id);
    return { success: true, message: `Welcome back, ${candidate.name.split(' ')[0]}.` };
  };

  const logout = () => {
    setUser(null);
    sessionStorage.removeItem(SESSION_KEY);
  };

  return <AuthContext.Provider value={{ user, login, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
