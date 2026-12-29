'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { warmBackend } from '@/lib/api';
import { BrandLogo } from '@/components/BrandLogo';
import { DocsModal } from '@/components/DocsModal';
import { Check, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';

/*
  DevFlow landing v3 — Dec 2026. Minimal.

  v1/v2 read as AI slop: sidebar chrome, yellow marker headline, pill
  cloud, feature card grid, FAQ — jellykit devices copied, taste absent.
  v3 subtracts. One column, typography carries it, flat neutral black,
  hairlines, white primary, colour only in 6px status dots.
  The one memorable thing is the voice: first person, the real reason
  this exists. The product surface is a short list, like the tool itself.
*/

type Status = 'todo' | 'doing' | 'review' | 'done';

interface DemoIssue {
  id: string;
  key: string;
  title: string;
  label: string;
  status: Status;
}

const STATUS: Record<Status, { name: string; dot: string }> = {
  todo: { name: 'To do', dot: 'bg-zinc-500' },
  doing: { name: 'In progress', dot: 'bg-sky-400' },
  review: { name: 'In review', dot: 'bg-amber-400' },
  done: { name: 'Done', dot: 'bg-emerald-400' },
};

const NEXT_STATUS: Record<Status, Status | null> = {
  todo: 'doing',
  doing: 'review',
  review: 'done',
  done: null,
};

/* Real bugs from shipping Loop alone — the list that started this. */
const INITIAL_ISSUES: DemoIssue[] = [
  { id: '1', key: 'LOOP-21', title: 'Chat push shows the sender name on the lock screen', label: 'notifications', status: 'todo' },
  { id: '2', key: 'LOOP-14', title: 'Phone numbers still visible after a ride is cancelled', label: 'privacy', status: 'doing' },
  { id: '3', key: 'LOOP-9', title: 'Waitlist offer never expires, seat stays blocked', label: 'rides', status: 'review' },
  { id: '4', key: 'LOOP-3', title: 'Delete account fails and rolls back silently', label: 'account', status: 'done' },
];

const FEATURES: [string, string][] = [
  [
    'Board and list',
    'The same issues as a Kanban board or a plain list, with search and filters. Statuses are just to do, in progress, in review, done.',
  ],
  [
    'Keyboard first',
    'J and K to move, C to create, X to select, Ctrl/Cmd+K for the command menu. Capturing a bug takes seconds, in the moment you find it.',
  ],
  [
    'Workspaces with roles',
    'Projects sit inside workspaces (owner, admin, member), and the backend checks workspace membership on every request.',
  ],
];

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#09090b]';

export default function LandingPage() {
  const router = useRouter();
  const { enterDemoSandbox } = useAuth();
  const [showDocsModal, setShowDocsModal] = useState(false);
  const [issues, setIssues] = useState<DemoIssue[]>(INITIAL_ISSUES);
  const [announcement, setAnnouncement] = useState('');

  // Wake the free-tier backend while the landing page is read.
  useEffect(() => { warmBackend(); }, []);

  const handleLaunchSandbox = () => {
    toast.success('Opening the sandbox…', {
      description: 'No login needed. Demo data stays in your browser.',
    });
    enterDemoSandbox();
    router.push('/dashboard');
  };

  const advanceIssue = (issue: DemoIssue) => {
    const next = NEXT_STATUS[issue.status];
    if (!next) return;
    setIssues((prev) =>
      prev.map((item) => (item.id === issue.id ? { ...item, status: next } : item)),
    );
    setAnnouncement(`${issue.key} moved to ${STATUS[next].name}.`);
  };

  const resetBoard = () => {
    setIssues(INITIAL_ISSUES);
    setAnnouncement('List reset to how it started.');
  };

  const doneCount = issues.filter((issue) => issue.status === 'done').length;

  return (
    <div className="min-h-screen bg-[#09090b] font-sans text-zinc-100 antialiased selection:bg-white selection:text-black">
      <a
        href="#main"
        className={`sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-5 focus:py-3 focus:text-base focus:font-medium focus:text-black ${focusRing}`}
      >
        Skip to content
      </a>

      <div className="mx-auto max-w-5xl px-6 sm:px-8">
        {/* Nav */}
        <header className="flex min-h-[72px] py-3 items-center gap-8">
          <Link
            href="/"
            className={`flex items-center gap-3.5 rounded-lg ${focusRing}`}
            aria-label="DevFlow home"
          >
            <BrandLogo size="sm" showText={false} />
            <span className="text-[17px] font-semibold tracking-tight text-white">DevFlow</span>
          </Link>
          <nav className="ml-auto flex items-center gap-1 sm:gap-3" aria-label="Main">
            <button
              type="button"
              onClick={() => setShowDocsModal(true)}
              className={`hidden rounded-lg px-3 py-2 text-sm text-zinc-400 transition-colors hover:text-white sm:block ${focusRing}`}
            >
              Docs
            </button>
            <a
              href="https://github.com/sanjaykamal2006/devflow"
              target="_blank"
              rel="noopener noreferrer"
              className={`hidden rounded-lg px-3 py-2 text-sm text-zinc-400 transition-colors hover:text-white sm:block ${focusRing}`}
            >
              GitHub
            </a>
            <Link
              href="/login"
              className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm text-zinc-300 transition-colors hover:text-white ${focusRing}`}
            >
              Sign in
            </Link>
            <button
              type="button"
              onClick={handleLaunchSandbox}
              className={`pressable whitespace-nowrap rounded-lg bg-white px-4 py-2 text-sm font-medium text-black transition-colors hover:bg-zinc-200 ${focusRing}`}
            >
              Try the sandbox
            </button>
          </nav>
        </header>

        <main id="main">
          {/* Hero */}
          <section className="ui-fade-up pb-12 pt-12 sm:pb-16 sm:pt-16">
            <p className="flex items-center gap-3 text-base text-zinc-500">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
              Issue tracking for solo developers and small teams
            </p>
            <h1 className="mt-6 max-w-2xl text-balance text-[42px] font-semibold leading-[1.08] tracking-[-0.03em] text-white sm:text-6xl">
              I kept losing track of my own bugs.
            </h1>
            <p className="mt-6 max-w-2xl text-pretty text-base leading-relaxed text-zinc-400 sm:text-lg">
              DevFlow is the small issue tracker I built while shipping Loop alone. Write the
              bug down, move it along, close it, forget it.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={handleLaunchSandbox}
                className={`pressable btn-primary transition-colors hover:bg-zinc-200 ${focusRing}`}
              >
                Try the sandbox
              </button>
              <Link
                href="/register"
                className={`pressable btn-ghost transition-colors hover:border-white/35 hover:text-white ${focusRing}`}
              >
                Create an account
              </Link>
            </div>
          </section>

          {/* Product surface: the list itself */}
          <section aria-labelledby="board-heading" className="ui-fade-up pb-14 sm:pb-16" style={{ '--ui-delay': '90ms' } as React.CSSProperties}>
            <div className="overflow-hidden rounded-2xl border border-white/[0.08]">
              <div className="flex items-center gap-4 border-b border-white/[0.08] bg-white/[0.02] px-5 py-3 sm:px-6">
                <h2 id="board-heading" className="whitespace-nowrap text-base font-medium text-zinc-200">
                  Loop — bug list
                </h2>
                <span className="hidden text-sm text-zinc-500 sm:block">demo</span>
                <span className="ml-auto whitespace-nowrap text-sm tabular-nums text-zinc-500">
                  {doneCount} of {issues.length} done
                </span>
                <button
                  type="button"
                  onClick={resetBoard}
                  className={`flex items-center gap-3 rounded-lg px-2 py-2 text-sm text-zinc-400 transition-colors hover:bg-white/[0.06] hover:text-white ${focusRing}`}
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  Reset
                </button>
              </div>
              <div className="ui-progress" aria-hidden="true"><div style={{ width: `${(doneCount / issues.length) * 100}%` }} /></div>
              <p className="sr-only" aria-live="polite">
                {announcement}
              </p>
              <ul className="divide-y divide-white/[0.06]">
                {issues.map((issue) => {
                  const next = NEXT_STATUS[issue.status];
                  return (
                    <li
                      key={`${issue.id}-${issue.status}`}
                      className="landing-card flex flex-wrap transition-colors hover:bg-white/[0.02] items-center gap-x-4 gap-y-2 px-5 py-4 sm:flex-nowrap sm:px-6"
                    >
                      <span className="order-2 flex shrink-0 items-center gap-3 text-[15px] text-zinc-400 sm:order-none sm:w-28">
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full transition-colors duration-300 ${STATUS[issue.status].dot}`}
                          aria-hidden="true"
                        />
                        {STATUS[issue.status].name}
                      </span>
                      <span
                        className="order-3 shrink-0 font-mono text-sm text-zinc-500 sm:order-none sm:w-16"
                        translate="no"
                      >
                        {issue.key}
                      </span>
                      <span
                        className={`order-1 min-w-0 flex-1 basis-full text-[17px] leading-snug sm:order-none sm:basis-auto ${
                          issue.status === 'done' ? 'text-zinc-500' : 'text-zinc-100'
                        }`}
                      >
                        {issue.title}
                      </span>
                      <span className="hidden shrink-0 text-[15px] text-zinc-500 md:block">
                        {issue.label}
                      </span>
                      {next ? (
                        <button
                          type="button"
                          onClick={() => advanceIssue(issue)}
                          aria-label={`Move ${issue.key} to ${STATUS[next].name}`}
                          className={`pressable order-4 ml-auto shrink-0 rounded-lg border border-white/10 px-3.5 py-2 text-sm text-zinc-300 transition-colors hover:border-white/30 hover:text-white sm:order-none sm:ml-0 ${focusRing}`}
                        >
                          {STATUS[next].name}
                        </button>
                      ) : (
                        <span className="order-4 ml-auto flex shrink-0 items-center gap-1 px-3.5 py-2 text-sm text-emerald-400 sm:order-none sm:ml-0">
                          <Check className="h-5 w-5" aria-hidden="true" />
                          Shipped
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
            <p className="mt-4 text-base text-zinc-500">
              In a real workspace, moves are saved on the server and shared with your team.
            </p>
          </section>

          {/* Features: text only */}
          <section aria-label="Features" className="border-t border-white/[0.08] py-14 sm:py-16">
            <div className="grid gap-10 sm:grid-cols-3 sm:gap-8">
              {FEATURES.map(([title, body]) => (
                <div key={title}>
                  <h2 className="text-[17px] font-semibold tracking-tight text-white">{title}</h2>
                  <p className="mt-2 text-pretty text-base leading-relaxed text-zinc-400">{body}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Story */}
          <section aria-label="Why DevFlow exists" className="border-t border-white/[0.08] py-14 sm:py-16">
            <p className="max-w-2xl text-pretty text-lg leading-relaxed text-zinc-300">
              Loop, a ride-sharing app for students, had real users and therefore real bugs —
              scattered across chats, screenshots and memory. DevFlow is the tool that problem
              produced: one place for every issue, small enough that keeping it updated is
              never the hard part. Connect a GitHub repo and a commit that says
              &ldquo;fixes DEV-1&rdquo; closes that issue — one-way only; DevFlow never
              writes back to GitHub.
            </p>
            <p className="mt-6 max-w-2xl text-pretty text-base leading-relaxed text-zinc-500">
              Honest limits: it runs on free hosting, so the backend can take a while to
              wake up after idle time; the sandbox is local to your browser; and there is
              no password-reset flow yet (signed-in users can change theirs in Settings).
            </p>
            <p className="mt-6 text-base text-zinc-500">
              Built with Next.js, Spring Boot and PostgreSQL.{' '}
              <a
                href="https://github.com/sanjaykamal2006/devflow"
                target="_blank"
                rel="noopener noreferrer"
                className={`rounded-sm text-zinc-300 underline decoration-white/25 underline-offset-4 transition-colors hover:text-white hover:decoration-white/60 ${focusRing}`}
              >
                Read the code on GitHub
              </a>
              .
            </p>
          </section>
        </main>

        <footer className="border-t border-white/[0.08] py-8">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <span className="flex items-center gap-3.5">
            <BrandLogo size="sm" showText={false} />
            <span className="text-base font-semibold tracking-tight text-white">DevFlow</span>
          </span>
          <nav className="ml-auto flex flex-wrap items-center justify-end gap-x-5 gap-y-2 text-base text-zinc-400" aria-label="Footer">
            <button
              type="button"
              onClick={() => setShowDocsModal(true)}
              className={`rounded-lg transition-colors hover:text-white ${focusRing}`}
            >
              Docs
            </button>
            <a
              href="https://github.com/sanjaykamal2006/devflow"
              target="_blank"
              rel="noopener noreferrer"
              className={`rounded-lg transition-colors hover:text-white ${focusRing}`}
            >
              GitHub
            </a>
            <Link href="/help" className={`rounded-lg transition-colors hover:text-white ${focusRing}`}>
              Help
            </Link>
            <Link href="/privacy" className={`rounded-lg transition-colors hover:text-white ${focusRing}`}>
              Privacy
            </Link>
            <Link href="/terms" className={`rounded-lg transition-colors hover:text-white ${focusRing}`}>
              Terms
            </Link>
            <Link href="/login" className={`rounded-lg transition-colors hover:text-white ${focusRing}`}>
              Sign in
            </Link>
          </nav>
          </div>
          <p className="mt-6 text-base leading-relaxed text-zinc-400">
            Built by <span className="font-medium text-zinc-200">Sanjay Kamal S</span>.{' '}
            <a href="https://github.com/sanjaykamal2006" target="_blank" rel="noopener noreferrer" className={`rounded-sm text-zinc-300 underline decoration-white/25 underline-offset-4 transition-colors hover:text-white hover:decoration-white/60 ${focusRing}`}>GitHub</a>
            {' · '}
            <a href="mailto:sanjaykamal1908@gmail.com" className={`rounded-sm text-zinc-300 underline decoration-white/25 underline-offset-4 transition-colors hover:text-white hover:decoration-white/60 ${focusRing}`}>sanjaykamal1908@gmail.com</a>
          </p>
        </footer>
      </div>

      <DocsModal
        isOpen={showDocsModal}
        onClose={() => setShowDocsModal(false)}
        onLaunchDemo={handleLaunchSandbox}
      />
    </div>
  );
}
