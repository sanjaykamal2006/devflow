'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { getToken } from '@/lib/api';

const PROTECTED_PREFIXES = ['/dashboard', '/workspaces', '/projects', '/issues', '/settings'];

export function isProtectedPath(pathname: string | null): boolean {
  if (!pathname) return false;
  return PROTECTED_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Redirects to /login when a protected route is opened with no session
 * token and no explicit demo sandbox. A token (real or demo) is required;
 * the demo flag alone is not a session.
 */
export function RouteGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { token, loading } = useAuth();
  // Local token check after mount (avoids hydration mismatch) so a
  // signed-in user is not blocked while the possibly cold-starting
  // backend validates the token.
  const [hasLocalToken, setHasLocalToken] = useState(false);
  useEffect(() => {
    setHasLocalToken(!!getToken());
  }, [pathname, token]);

  const protectedRoute = isProtectedPath(pathname);
  const authorized = loading ? hasLocalToken || !!token : !!token;

  useEffect(() => {
    if (protectedRoute && !loading && !token) {
      router.replace('/login');
    }
  }, [protectedRoute, loading, token, router]);

  if (protectedRoute && !authorized) {
    return (
      <div className="min-h-[50vh] flex items-center justify-center px-5">
        <p className="text-base text-zinc-400">Redirecting to sign in…</p>
      </div>
    );
  }

  return <>{children}</>;
}
