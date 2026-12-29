'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { warmBackend } from '@/lib/api';
import { BrandLogo } from '@/components/BrandLogo';
import { Eye, EyeOff } from 'lucide-react';
import { DotsLoader } from '@/components/ui-bits';
import { toast } from 'sonner';

export default function LoginPage() {
  const { login, enterDemoSandbox, user, token, loading: authLoading, isDemo } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [activePersona, setActivePersona] = useState<'demo' | 'custom'>('custom');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Wake the free-tier backend while credentials are typed.
  useEffect(() => { warmBackend(); }, []);
  // Already signed in (real account): no reason to show auth forms.
  useEffect(() => {
    if (!authLoading && token && user && !isDemo) router.replace('/dashboard');
  }, [authLoading, token, user, isDemo, router]);

  const selectDemo = () => {
    setActivePersona('demo');
    setError(null);
  };

  const selectCustom = () => {
    setActivePersona('custom');
    setEmail('');
    setPassword('');
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Demo is the local sandbox, not a shared account with a known password.
    if (activePersona === 'demo') {
      handleInstantSandbox();
      return;
    }
    if (!email || !password) return;

    setLoading(true);
    setError(null);

    try {
      await login(email.trim(), password);
      toast.success('Welcome back to DevFlow');
      router.push('/dashboard');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Invalid credentials. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = (e: React.MouseEvent) => {
    e.preventDefault();
    toast.info('Password reset is not available', {
      description: 'There is no reset email yet. If you are still signed in elsewhere, change it in Settings; otherwise use the demo sandbox to look around.',
    });
  };

  const handleInstantSandbox = () => {
    toast.success('Opening the demo sandbox', {
      description: 'No account needed. Demo data only.',
    });
    enterDemoSandbox();
    router.push('/dashboard');
  };

  return (
    <main className="min-h-[100dvh] w-full bg-[#09090b] text-zinc-100 flex flex-col items-center justify-center px-5 py-10">
      <div className="ui-fade-up w-full max-w-[440px]">
        <div className="flex flex-col items-center text-center">
          <BrandLogo size="md" showText={false} />
          <h1 className="mt-5 text-3xl font-semibold tracking-tight text-white">
            Sign in to DevFlow
          </h1>
          <p className="mt-1 text-base text-zinc-400">Use your account, or try the demo.</p>
        </div>

        {/* Demo / your account */}
        <div className="mt-6 grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#101012] border border-white/[0.08]">
          <button
            type="button"
            onClick={selectDemo}
            aria-pressed={activePersona === 'demo'}
            className={`h-11 px-4 rounded-lg text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
              activePersona === 'demo'
                ? 'bg-white/[0.08] text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Demo sandbox
          </button>
          <button
            type="button"
            onClick={selectCustom}
            aria-pressed={activePersona === 'custom'}
            className={`h-11 px-4 rounded-lg text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
              activePersona === 'custom'
                ? 'bg-white/[0.08] text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Your account
          </button>
        </div>

        {error && (
          <div role="alert" className="mt-4 flex items-start gap-3.5 rounded-xl border border-white/[0.08] bg-[#101012] p-3 text-base text-zinc-300">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          {activePersona === 'demo' ? (
            <p className="rounded-xl border border-white/[0.08] bg-[#101012] px-4 py-3 text-sm text-zinc-400">No email or password needed. Sample data, stays in this browser.</p>
          ) : (<>

          <div className="space-y-1.5.5">
            <label htmlFor="login-email" className="block text-base font-medium text-zinc-300">
              Email
            </label>
            <input
              id="login-email"
              type="email"
              required
              autoComplete="email"
              spellCheck={false}
              inputMode="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setActivePersona('custom');
              }}
              placeholder="name@company.com"
              className="w-full h-11 bg-[#101012] border border-white/[0.08] rounded-xl px-4 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/[0.25] focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
            />
          </div>

          <div className="space-y-1.5.5">
            <label htmlFor="login-password" className="block text-base font-medium text-zinc-300">
              Password
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setActivePersona('custom');
                }}
                placeholder="••••••••"
                className="w-full h-11 bg-[#101012] border border-white/[0.08] rounded-xl px-4 pr-10 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/[0.25] focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
              </button>
            </div>
          </div>

          {/* No "Keep me signed in" toggle: sessions always persist in
              this browser until logout/token expiry, so the checkbox
              would be a dead control. */}
          <div className="flex items-center justify-end text-base">
            <button
              type="button"
              onClick={handleForgotPassword}
              className="text-zinc-400 hover:text-white transition-colors cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              Forgot password?
            </button>
          </div>

          </>)}
          <button
            type="submit"
            disabled={loading || (activePersona !== 'demo' && (!email || !password))}
            className="pressable w-full h-11 bg-white hover:bg-zinc-200 text-zinc-950 font-medium rounded-xl text-base transition-colors flex items-center justify-center gap-3 disabled:bg-zinc-800 disabled:text-zinc-400 disabled:hover:bg-zinc-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            {loading ? (
              <DotsLoader label="Please wait" />
            ) : (
              <span>{activePersona === 'demo' ? 'Open demo sandbox' : 'Sign in'}</span>
            )}
          </button>
        </form>


        <div className="mt-8 text-center space-y-3 text-base text-zinc-500">
          <p>
            Don&apos;t have an account?{' '}
            <Link
              href="/register"
              className="text-zinc-200 hover:text-white font-medium underline underline-offset-4 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              Sign up
            </Link>
          </p>
          <p>
            <Link
              href="/"
              className="hover:text-zinc-300 transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              Back to home
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
