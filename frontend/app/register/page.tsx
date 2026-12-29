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

export default function RegisterPage() {
  const { register, enterDemoSandbox, user, token, loading: authLoading, isDemo } = useAuth();
  const router = useRouter();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Wake the free-tier backend while the form is filled in.
  useEffect(() => { warmBackend(); }, []);
  // Already signed in (real account): no reason to show auth forms.
  useEffect(() => {
    if (!authLoading && token && user && !isDemo) router.replace('/dashboard');
  }, [authLoading, token, user, isDemo, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName || !email || !password) return;

    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      await register(email.trim(), password, fullName.trim());
      toast.success('Account created successfully', {
        description: 'Welcome to DevFlow workspace.',
      });
      router.push('/dashboard');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Registration failed. Please try again.');
    } finally {
      setLoading(false);
    }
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
            Create your account
          </h1>
          <p className="mt-1 text-base text-zinc-400">Start tracking issues in DevFlow.</p>
        </div>

        {error && (
          <div role="alert" className="mt-6 flex items-start gap-3.5 rounded-xl border border-white/[0.08] bg-[#101012] p-3 text-base text-zinc-300">
            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div className="space-y-1.5.5">
            <label htmlFor="reg-name" className="block text-base font-medium text-zinc-300">
              Full name
            </label>
            <input
              id="reg-name"
              type="text"
              required
              autoFocus
              autoComplete="name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Alex Morgan"
              className="w-full h-11 bg-[#101012] border border-white/[0.08] rounded-xl px-4 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/[0.25] focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
            />
          </div>

          <div className="space-y-1.5.5">
            <label htmlFor="reg-email" className="block text-base font-medium text-zinc-300">
              Email
            </label>
            <input
              id="reg-email"
              type="email"
              required
              autoComplete="email"
              spellCheck={false}
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="w-full h-11 bg-[#101012] border border-white/[0.08] rounded-xl px-4 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/[0.25] focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
            />
          </div>

          <div className="space-y-1.5.5">
            <label htmlFor="reg-password" className="block text-base font-medium text-zinc-300">
              Password
            </label>
            <div className="relative">
              <input
                id="reg-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                minLength={8}
                className="w-full h-11 bg-[#101012] border border-white/[0.08] rounded-xl px-4 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/[0.25] focus-visible:ring-2 focus-visible:ring-white/40 transition-colors pr-10"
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

          <button
            type="submit"
            disabled={loading || !fullName || !email || !password}
            className="pressable w-full h-11 bg-white hover:bg-zinc-200 text-zinc-950 font-medium rounded-xl text-base transition-colors flex items-center justify-center gap-3 disabled:bg-zinc-800 disabled:text-zinc-400 disabled:hover:bg-zinc-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
          >
            {loading ? (
              <DotsLoader label="Please wait" />
            ) : (
              <span>Create account</span>
            )}
          </button>
        </form>

        <button
          type="button"
          onClick={handleInstantSandbox}
          className="pressable mt-3 w-full h-11 rounded-xl border border-white/[0.08] bg-transparent hover:bg-white/[0.04] text-zinc-200 text-base font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          Try the demo sandbox
        </button>

        <div className="mt-8 text-center space-y-3 text-base text-zinc-500">
          <p>
            Already have an account?{' '}
            <Link
              href="/login"
              className="text-zinc-200 hover:text-white font-medium underline underline-offset-4 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              Sign in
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
