'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';

const CHECKLIST_KEY = 'devflow_onboarding_checklist_v1';

const linkCls =
  'text-zinc-200 underline decoration-white/25 underline-offset-4 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-sm';

interface Step {
  id: string;
  title: string;
  body: React.ReactNode;
}

const STEPS: Step[] = [
  {
    id: 'account',
    title: 'Create your account (or try the demo first)',
    body: (
      <>
        The demo sandbox needs no account and stays in your browser.{' '}
        <Link href="/register" className={linkCls}>Create an account</Link> when you
        want work saved on the server. Use an email you control and a password you
        will remember — there is no password-reset email (see below).
      </>
    ),
  },
  {
    id: 'workspace',
    title: 'Create a workspace',
    body: (
      <>
        From the <Link href="/dashboard" className={linkCls}>dashboard</Link>, create
        a workspace for your team or just yourself. Owners and admins can rename it
        later from the workspace page.
      </>
    ),
  },
  {
    id: 'project',
    title: 'Add a project',
    body: (
      <>
        Inside the workspace, add a project with a short key like{' '}
        <span className="font-mono text-zinc-300">API</span> — issues in it get keys
        like <span className="font-mono text-zinc-300">API-1</span>. Owners/admins
        can edit, archive (in this browser), or delete a project from its page.
      </>
    ),
  },
  {
    id: 'issue',
    title: 'Write down your first issue',
    body: (
      <>
        Open the project board and press <span className="font-mono text-zinc-300">C</span>{' '}
        or use the New Issue button. Move it along: to do → in progress → in review →
        done. <span className="font-mono text-zinc-300">J</span>/
        <span className="font-mono text-zinc-300">K</span> move through the list,{' '}
        <span className="font-mono text-zinc-300">Ctrl/Cmd+K</span> opens the command menu.
      </>
    ),
  },
  {
    id: 'team',
    title: 'Add your team (optional)',
    body: (
      <>
        On the workspace Members tab, an owner/admin can add someone by email. No
        invite email is sent — they must already have a DevFlow account, and they
        will simply see the workspace next time they sign in.
      </>
    ),
  },
  {
    id: 'github',
    title: 'Connect GitHub (optional)',
    body: (
      <>
        On a project page, an owner/admin can link a public GitHub repo. A commit
        or merged PR that says <span className="font-mono text-zinc-300">fixes API-1</span>{' '}
        then closes that issue. It is one-way: DevFlow never writes back to GitHub.
      </>
    ),
  },
  {
    id: 'export',
    title: 'Know where your data export is',
    body: (
      <>
        <Link href="/settings" className={linkCls}>Settings</Link> can download a
        JSON copy of your profile, workspaces, projects, issues, comments, and
        labels. DevFlow runs on free hosting, so keeping your own copy is a good idea.
      </>
    ),
  },
];

const FAQS: { q: string; a: React.ReactNode }[] = [
  {
    q: 'I forgot my password. Can you email me a reset link?',
    a: (
      <>
        No — DevFlow has <strong className="text-zinc-200">no password-reset email</strong>{' '}
        and sends no email at all. If you are still signed in anywhere, change your
        password in <Link href="/settings" className={linkCls}>Settings</Link> (your
        current password is required). If you are signed out everywhere, there is no
        self-service recovery; email{' '}
        <a href="mailto:sanjaykamal1908@gmail.com" className={linkCls}>
          sanjaykamal1908@gmail.com
        </a>{' '}
        and it will be looked at manually, with no guarantee.
      </>
    ),
  },
  {
    q: 'Why is the first load so slow?',
    a: 'The backend runs on a free tier and sleeps when idle. The first request can take up to a minute while it wakes; DevFlow shows a waking-up notice and never silently swaps in demo data. If it still fails, retry — nothing was saved.',
  },
  {
    q: 'What is the difference between the demo and a real account?',
    a: 'Demo data lives only in your browser, is not shared, and is lost when browser storage is cleared or the sandbox is reset. A real account saves workspaces on the server, shares them with members, and can connect GitHub and webhooks.',
  },
  {
    q: 'I added a member but they got no email. Did it work?',
    a: 'That is expected: no invite email is sent. The person must already have an account with that exact email; if they do, the workspace appears for them when they sign in. Check the Members tab to see who is actually in.',
  },
  {
    q: 'What does archiving a project do?',
    a: 'Archiving is a browser-local mark: it hides the project from your workspace list in this browser only. There is no archived state on the server, so your team still sees the project, its issues are untouched, and signing out clears the mark. Use delete (owner/admin, permanent) only when the project should really go.',
  },
  {
    q: 'Can I get my data out?',
    a: (
      <>
        Yes — <Link href="/settings" className={linkCls}>Settings → Your data</Link>{' '}
        downloads a JSON export. It never includes your password or session token.
        There is no import yet.
      </>
    ),
  },
  {
    q: 'How do I delete my account?',
    a: (
      <>
        There is no self-service delete-account button yet. Owners can delete whole
        workspaces and owners/admins can delete projects and issues in the app. For
        account removal, email{' '}
        <a href="mailto:sanjaykamal1908@gmail.com" className={linkCls}>
          sanjaykamal1908@gmail.com
        </a>{' '}
        from the account&apos;s email address.
      </>
    ),
  },
];

export default function HelpPage() {
  const [done, setDone] = useState<Record<string, boolean>>({});

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CHECKLIST_KEY);
      if (raw) setDone(JSON.parse(raw) as Record<string, boolean>);
    } catch {
      // Unreadable checklist: start fresh rather than failing the page.
    }
  }, []);

  const toggle = (id: string) => {
    setDone((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem(CHECKLIST_KEY, JSON.stringify(next));
      } catch {
        // Storage unavailable: ticks still work for this visit.
      }
      return next;
    });
  };

  const doneCount = STEPS.filter((s) => done[s.id]).length;

  return (
    <div className="mx-auto max-w-3xl px-6 py-14">
      <h1 className="text-3xl font-semibold tracking-tight text-white">Help</h1>
      <p className="mt-3 text-base leading-relaxed text-zinc-400">
        DevFlow is a small issue tracker for solo developers and small teams:
        workspaces hold projects, projects hold issues. Start with the checklist,
        then check the questions below.
      </p>

      <section aria-labelledby="checklist-heading" className="mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 id="checklist-heading" className="text-lg font-semibold text-white">
            Getting started checklist
          </h2>
          <span className="text-sm tabular-nums text-zinc-500">
            {doneCount} of {STEPS.length} done
          </span>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-zinc-500">
          Ticks are kept in this browser only (signing out clears them). They are a
          guide, not a record — DevFlow does not check whether you really did each step.
        </p>
        <ul className="mt-5 divide-y divide-white/[0.08] border-y border-white/[0.08]">
          {STEPS.map((step, i) => {
            const isDone = !!done[step.id];
            return (
              <li key={step.id} className="flex gap-4 py-5">
                <button
                  type="button"
                  onClick={() => toggle(step.id)}
                  aria-pressed={isDone}
                  aria-label={`${isDone ? 'Unmark' : 'Mark done'}: ${step.title}`}
                  className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                    isDone
                      ? 'border-white bg-white text-zinc-950'
                      : 'border-white/[0.16] text-transparent hover:border-white/40'
                  }`}
                >
                  <Check className="h-4 w-4" aria-hidden="true" />
                </button>
                <div>
                  <h3
                    className={`text-base font-medium ${isDone ? 'text-zinc-500 line-through' : 'text-zinc-100'}`}
                  >
                    {i + 1}. {step.title}
                  </h3>
                  <p className="mt-1 text-base leading-relaxed text-zinc-400">{step.body}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="faq-heading" className="mt-12">
        <h2 id="faq-heading" className="text-lg font-semibold text-white">
          Common questions
        </h2>
        <div className="mt-2">
          {FAQS.map((faq) => (
            <div key={faq.q} className="border-t border-white/[0.08] py-6">
              <h3 className="text-base font-medium text-zinc-100">{faq.q}</h3>
              <p className="mt-2 text-base leading-relaxed text-zinc-400">{faq.a}</p>
            </div>
          ))}
        </div>
      </section>

      <p className="border-t border-white/[0.08] pt-7 text-base leading-relaxed text-zinc-400">
        Still stuck? Email{' '}
        <a href="mailto:sanjaykamal1908@gmail.com" className={linkCls}>
          sanjaykamal1908@gmail.com
        </a>
        . DevFlow is a personal project, so replies are best-effort. See also{' '}
        <Link href="/privacy" className={linkCls}>Privacy</Link> and{' '}
        <Link href="/terms" className={linkCls}>Terms</Link>.
      </p>
    </div>
  );
}
