'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { warmBackend } from '@/lib/api';
import { BrandLogo } from '@/components/BrandLogo';
import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { toast } from 'sonner';

export default function LoginPage() {
  const { login, enterDemoSandbox } = useAuth();
  const router = useRouter();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [activePersona, setActivePersona] = useState<'demo' | 'custom'>('custom');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Wake the free-tier backend while credentials are typed.
  useEffect(() => { warmBackend(); }, []);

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
      description: 'Use the demo sandbox to look around.',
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
    <main className="min-h-[100dvh] w-full bg-[#09090b] text-zinc-100 flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-[380px]">
        <div className="flex flex-col items-center text-center">
          <BrandLogo size="md" showText={false} />
          <h1 className="mt-5 text-2xl font-semibold tracking-tight text-white">
            Sign in to DevFlow
          </h1>
          <p className="mt-1 text-sm text-zinc-400">Use your account, or try the demo.</p>
        </div>

        {/* Demo / your account */}
        <div className="mt-6 grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#101012] border border-white/[0.08]">
          <button
            type="button"
            onClick={selectDemo}
            aria-pressed={activePersona === 'demo'}
            className={`h-9 px-3 rounded-md text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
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
            className={`h-9 px-3 rounded-md text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
              activePersona === 'custom'
                ? 'bg-white/[0.08] text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Your account
          </button>
        </div>

        {error && (
          <div role="alert" className="mt-4 flex items-start gap-2.5 rounded-lg border border-white/[0.08] bg-[#101012] p-3 text-sm text-zinc-300">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="login-email" className="block text-sm font-medium text-zinc-300">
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
              className="w-full h-10 bg-[#101012] border border-white/[0.08] rounded-lg px-3 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/[0.25] focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="login-password" className="block text-sm font-medium text-zinc-300">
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
                className="w-full h-10 bg-[#101012] border border-white/[0.08] rounded-lg px-3 pr-10 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/[0.25] focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-md text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-sm">
            <label className="flex items-center gap-2 cursor-pointer text-zinc-400 hover:text-zinc-200">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="h-4 w-4 rounded border-white/20 bg-[#101012] accent-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              />
              <span>Keep me signed in</span>
            </label>
            <button
              type="button"
              onClick={handleForgotPassword}
              className="text-zinc-400 hover:text-white transition-colors cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              Forgot password?
            </button>
          </div>

          <button
            type="submit"
            disabled={loading || (activePersona !== 'demo' && (!email || !password))}
            className="w-full h-10 bg-white hover:bg-zinc-200 text-zinc-950 font-medium rounded-lg text-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <span>{activePersona === 'demo' ? 'Open demo sandbox' : 'Sign in'}</span>
            )}
          </button>
        </form>

        <button
          type="button"
          onClick={handleInstantSandbox}
          className="mt-3 w-full h-10 rounded-lg border border-white/[0.08] bg-transparent hover:bg-white/[0.04] text-zinc-200 text-sm font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          Try the demo sandbox
        </button>

        <div className="mt-8 text-center space-y-2 text-sm text-zinc-500">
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
