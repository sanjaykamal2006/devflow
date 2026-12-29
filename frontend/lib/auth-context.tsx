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
  enterDemoSandbox: () => Promise<void>;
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
    const res = await api.auth.register({ email, password, fullName });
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

  const enterDemoSandbox = async () => {
    const res = apiEnterDemo();
    setTokenState(res.accessToken);
    setUser(res.user);
    setIsDemo(true);
  };

  const exitDemoSandbox = () => {
    apiExitDemo();
    setTokenState(null);
    setUser(null);
    setIsDemo(false);
    if (typeof window !== 'undefined') {
      window.location.href = '/register';
    }
  };

  const logout = () => {
    // Server logout only for real sessions, and never let it block or
    // resurrect local state. Demo flag + token are always cleared, so the
    // next real login cannot stay in mock mode.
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
