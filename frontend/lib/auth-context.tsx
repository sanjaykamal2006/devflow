'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { User } from '@/types';
import {
  api,
  ApiError,
  clearSession,
  getToken,
  setToken,
  setDemoMode,
  enterDemoSandbox as apiEnterDemo,
  exitDemoSandbox as apiExitDemo,
  isDemoMode,
} from './api';

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  isDemo: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, fullName: string) => Promise<void>;
  logout: () => void;
  enterDemoSandbox: (options?: { reset?: boolean }) => Promise<void>;
  exitDemoSandbox: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function cachedUser(): User | null {
  try {
    const raw = localStorage.getItem('devflow_user');
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [token, setTokenState] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isDemo, setIsDemo] = useState(false);

  const refreshUser = async () => {
    try {
      const currentUser = await api.auth.getMe();
      setUser(currentUser);
      setIsDemo(isDemoMode());
      try {
        localStorage.setItem('devflow_user', JSON.stringify(currentUser));
      } catch {
        // storage unavailable; session still works in memory
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        // Session really is invalid: clear token AND demo flag.
        clearSession();
        setUser(null);
        setTokenState(null);
        setIsDemo(false);
      } else {
        // Server unreachable / still waking up: keep the token so a cold
        // start does not log the user out. Show the last known profile;
        // data screens surface their own honest load errors.
        setUser((prev) => prev ?? cachedUser());
        setIsDemo(isDemoMode());
      }
    }
  };

  useEffect(() => {
    const existingToken = getToken();
    if (existingToken) {
      setTokenState(existingToken);
      setIsDemo(isDemoMode());
      setUser(cachedUser());
      refreshUser().finally(() => setLoading(false));
    } else {
      // Demo flag without a token is not a session.
      if (isDemoMode()) setDemoMode(false);
      setIsDemo(false);
      setLoading(false);
    }
  }, []);

  const login = async (email: string, password: string) => {
    // A real login must never run through the demo sandbox.
    clearSession();
    const res = await api.auth.login({ email, password });
    setToken(res.accessToken);
    setTokenState(res.accessToken);
    setUser(res.user);
    setIsDemo(false);
    try {
      localStorage.setItem('devflow_user', JSON.stringify(res.user));
    } catch {
      // ignore
    }
  };

  const register = async (email: string, password: string, fullName: string) => {
    clearSession();
    await api.auth.register({ email, password, fullName });
    // Register returns a generic anti-enumeration response; sign in next.
    const res = await api.auth.login({ email, password });
    setToken(res.accessToken);
    setTokenState(res.accessToken);
    setUser(res.user);
    setIsDemo(false);
    try {
      localStorage.setItem('devflow_user', JSON.stringify(res.user));
    } catch {
      // ignore
    }
  };

  const enterDemoSandbox = async (options?: { reset?: boolean }) => {
    // apiEnterDemo parks any real session; exit restores it.
    const res = apiEnterDemo(options);
    setTokenState(res.accessToken);
    setUser(res.user);
    setIsDemo(true);
  };

  const exitDemoSandbox = () => {
    const res = apiExitDemo();
    setIsDemo(false);
    if (res.restored) {
      // Back to the real session that was parked on demo entry.
      setTokenState(res.token);
      setUser(res.user);
      if (typeof window !== 'undefined') {
        window.location.href = '/dashboard';
      }
    } else {
      setTokenState(null);
      setUser(null);
      if (typeof window !== 'undefined') {
        window.location.href = '/';
      }
    }
  };

  const logout = () => {
    // Server logout only for real sessions, and never let it block or
    // resurrect local state. clearSession wipes all local residue
    // (token, demo flag, parked pre-demo session, notifications, custom
    // views, webhook configs, mock DB), so the next person on this
    // browser inherits nothing. Note: logging out from inside the demo
    // also discards the parked real session locally; its JWT remains
    // valid server-side until expiry (no revocation endpoint).
    if (!isDemoMode() && getToken()) {
      api.auth.logout().catch(() => {});
    }
    clearSession();
    setTokenState(null);
    setUser(null);
    setIsDemo(false);
    if (typeof window !== 'undefined') {
      window.location.href = '/login';
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isDemo,
        login,
        register,
        logout,
        enterDemoSandbox,
        exitDemoSandbox,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
