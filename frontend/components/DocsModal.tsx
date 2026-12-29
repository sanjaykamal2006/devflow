'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  X,
  BookOpen,
  Keyboard,
  Terminal,
  Cpu,
  Webhook,
  Layers,
  Copy,
  Check,
} from 'lucide-react';
import { toast } from 'sonner';

interface DocsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onLaunchDemo?: () => void;
}

type TabType = 'quickstart' | 'vim' | 'cli' | 'architecture' | 'webhooks' | 'api';

export function DocsModal({ isOpen, onClose, onLaunchDemo }: DocsModalProps) {
  const [activeTab, setActiveTab] = useState<TabType>('quickstart');
  const [copiedCode, setCopiedCode] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCopy = (code: string, id: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(id);
    toast.success('Copied to clipboard');
    setTimeout(() => setCopiedCode(null), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-6 sm:p-8 bg-black/85">
      <div role="dialog" aria-modal="true" aria-label="DevFlow documentation" className="relative w-full max-w-4xl max-h-[88vh] rounded-2xl bg-[#101012] border border-white/10 flex flex-col overflow-hidden text-zinc-100 select-text font-sans">
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between bg-[#09090b]">
          <div className="flex items-center gap-4">
            <div className="w-11 h-11 rounded-xl bg-white/[0.04] border border-white/10 flex items-center justify-center text-zinc-400">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-heading font-semibold text-xl text-white">DevFlow guide</h2>
              <p className="text-sm text-zinc-400">Shortcuts, CLI, architecture basics, webhooks and the REST API</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close documentation"
            className="p-1.5 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Area: Sidebar + Body */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden min-h-0">
          {/* Navigation Sidebar */}
          <div className="w-full md:w-56 p-3 border-b md:border-b-0 md:border-r border-white/[0.08] bg-[#09090b] flex md:flex-col gap-1 overflow-x-auto shrink-0">
            <button
              onClick={() => setActiveTab('quickstart')}
              className={`flex items-center gap-3.5 px-4 py-3 rounded-2xl text-sm font-medium transition-colors cursor-pointer text-left whitespace-nowrap ${
                activeTab === 'quickstart'
                  ? 'bg-white/10 text-white font-semibold border border-white/10'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'
              }`}
            >
              <Layers className="w-5 h-5 text-zinc-400" />
              <span>Quickstart</span>
            </button>
            <button
              onClick={() => setActiveTab('vim')}
              className={`flex items-center gap-3.5 px-4 py-3 rounded-2xl text-sm font-medium transition-colors cursor-pointer text-left whitespace-nowrap ${
                activeTab === 'vim'
                  ? 'bg-white/10 text-white font-semibold border border-white/10'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'
              }`}
            >
              <Keyboard className="w-5 h-5 text-zinc-400" />
              <span>Vim Shortcuts</span>
            </button>
            <button
              onClick={() => setActiveTab('cli')}
              className={`flex items-center gap-3.5 px-4 py-3 rounded-2xl text-sm font-medium transition-colors cursor-pointer text-left whitespace-nowrap ${
                activeTab === 'cli'
                  ? 'bg-white/10 text-white font-semibold border border-white/10'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'
              }`}
            >
              <Terminal className="w-5 h-5 text-emerald-400" />
              <span>CLI Companion</span>
            </button>
            <button
              onClick={() => setActiveTab('architecture')}
              className={`flex items-center gap-3.5 px-4 py-3 rounded-2xl text-sm font-medium transition-colors cursor-pointer text-left whitespace-nowrap ${
                activeTab === 'architecture'
                  ? 'bg-white/10 text-white font-semibold border border-white/10'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'
              }`}
            >
              <Cpu className="w-5 h-5 text-amber-400" />
              <span>Architecture</span>
            </button>
            <button
              onClick={() => setActiveTab('webhooks')}
              className={`flex items-center gap-3.5 px-4 py-3 rounded-2xl text-sm font-medium transition-colors cursor-pointer text-left whitespace-nowrap ${
                activeTab === 'webhooks'
                  ? 'bg-white/10 text-white font-semibold border border-white/10'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'
              }`}
            >
              <Webhook className="w-5 h-5 text-rose-400" />
              <span>Webhooks</span>
            </button>
            <button
              onClick={() => setActiveTab('api')}
              className={`flex items-center gap-3.5 px-4 py-3 rounded-2xl text-sm font-medium transition-colors cursor-pointer text-left whitespace-nowrap ${
                activeTab === 'api'
                  ? 'bg-white/10 text-white font-semibold border border-white/10'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/5'
              }`}
            >
              <Terminal className="w-5 h-5 text-zinc-400" />
              <span>REST API</span>
            </button>
          </div>

          {/* Tab Content Body */}
          <div className="flex-1 p-8 overflow-y-auto space-y-6">
            {activeTab === 'quickstart' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-xl font-semibold text-white font-heading">Getting started</h3>
                  <p className="text-sm text-zinc-400 mt-1">
                    DevFlow is a small issue tracker for developers: workspaces, projects, and issues on a board or in a list.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/[0.08] space-y-3">
                    <span className="text-sm font-semibold text-zinc-300 uppercase tracking-wider">1. Demo</span>
                    <p className="text-sm text-zinc-300 leading-relaxed">
                      No account needed. The demo runs entirely in your browser, so anything you change stays on this device and is not shared.
                    </p>
                  </div>
                  <div className="p-6 rounded-2xl bg-white/[0.03] border border-white/[0.08] space-y-3">
                    <span className="text-sm font-semibold text-zinc-300 uppercase tracking-wider">2. Account workspaces</span>
                    <p className="text-sm text-zinc-300 leading-relaxed">
                      Sign in to keep workspaces on the server instead of in this browser, and to connect GitHub and webhooks.
                    </p>
                  </div>
                </div>

                <div className="p-6 rounded-2xl bg-[#09090b] border border-white/[0.08] space-y-3">
                  <span className="text-sm font-semibold text-zinc-200">First steps</span>
                  <ol className="text-sm text-zinc-400 space-y-1.5 list-decimal list-inside">
                    <li>Create a workspace from the dashboard (owners/admins can rename it later).</li>
                    <li>Add a project with a short key like <span className="font-mono text-zinc-300">API</span>; owners/admins can edit or delete it from its page.</li>
                    <li>Write down an issue and move it: to do → in progress → in review → done.</li>
                    <li>Optionally add teammates by email (they need an account first; no invite email is sent) and link a GitHub repo.</li>
                  </ol>
                  <p className="text-sm text-zinc-400">
                    The{' '}
                    <Link href="/help" onClick={onClose} className="text-zinc-200 underline underline-offset-4 hover:text-white">
                      help page
                    </Link>{' '}
                    has the same steps as a checklist.
                  </p>
                </div>

                <div className="p-6 rounded-2xl bg-[#09090b] border border-white/[0.08] space-y-3">
                  <span className="text-sm font-semibold text-zinc-200">Honest limits</span>
                  <ul className="text-sm text-zinc-400 space-y-1.5 list-disc list-inside">
                    <li>No email at all: no verification, no invites, and <strong className="text-zinc-200">no password-reset email</strong>. Signed-in users can change their password in Settings.</li>
                    <li>Free-tier hosting sleeps when idle, so the first request can take up to a minute.</li>
                    <li>Archiving a project is browser-local only — it hides the project in this browser; your team still sees it.</li>
                    <li>Settings can download a JSON export of your data. There is no import and no self-service account deletion yet.</li>
                  </ul>
                </div>

                <div className="p-6 rounded-2xl bg-[#09090b] border border-white/[0.08] space-y-3">
                  <span className="text-sm font-mono font-semibold text-zinc-300">How it is built:</span>
                  <ul className="text-sm text-zinc-400 space-y-1.5 list-disc list-inside">
                    <li><strong className="text-white">Frontend:</strong> Next.js (App Router), with a local demo mode that needs no backend</li>
                    <li><strong className="text-white">Backend API:</strong> Spring Boot (Java) REST API</li>
                    <li><strong className="text-white">Database:</strong> PostgreSQL</li>
                  </ul>
                </div>
              </div>
            )}

            {activeTab === 'vim' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-xl font-semibold text-white font-heading">Keyboard shortcuts</h3>
                  <p className="text-sm text-zinc-400 mt-1">
                    Move through issues and act on them without the mouse.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-sm">
                  <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-between">
                    <div>
                      <span className="text-zinc-200 block font-sans font-semibold">Row Selection Down / Up</span>
                      <span className="text-[13px] text-zinc-500">Cycle through issue rows in list view</span>
                    </div>
                    <kbd className="px-2 py-2 rounded bg-white/10 text-zinc-200 font-semibold text-sm">J / K</kbd>
                  </div>
                  <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-between">
                    <div>
                      <span className="text-zinc-200 block font-sans font-semibold">Create New Issue</span>
                      <span className="text-[13px] text-zinc-500">Opens issue creation on the dashboard and board</span>
                    </div>
                    <kbd className="px-2 py-2 rounded bg-white/10 text-zinc-200 font-semibold text-sm">C</kbd>
                  </div>
                  <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-between">
                    <div>
                      <span className="text-zinc-200 block font-sans font-semibold">Command palette</span>
                      <span className="text-[13px] text-zinc-500">Search projects and issues, or jump to an action</span>
                    </div>
                    <kbd className="px-2 py-2 rounded bg-white/10 text-zinc-200 font-semibold text-sm">⌘K</kbd>
                  </div>
                  <div className="p-3 rounded-2xl bg-white/[0.03] border border-white/[0.08] flex items-center justify-between">
                    <div>
                      <span className="text-zinc-200 block font-sans font-semibold">Toggle Selection</span>
                      <span className="text-[13px] text-zinc-500">Select or deselect the focused row in list view</span>
                    </div>
                    <kbd className="px-2 py-2 rounded bg-white/10 text-zinc-200 font-semibold text-sm">X</kbd>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'cli' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-xl font-semibold text-white font-heading">CLI</h3>
                  <p className="text-sm text-zinc-400 mt-1">
                    An experimental CLI in this repo. It is not published to npm and may not match the current API — treat it as a starting point, not a supported tool.
                  </p>
                </div>

                <div className="p-6 rounded-2xl bg-[#09090b] border border-white/[0.08] space-y-4 font-mono text-sm">
                  <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                    <span className="text-zinc-400 font-sans font-semibold">CLI Commands</span>
                    <button
                      onClick={() => handleCopy('devflow start QE-101', 'cli-all')}
                      className="flex items-center gap-1 text-[13px] text-zinc-400 hover:text-zinc-300"
                    >
                      {copiedCode === 'cli-all' ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>Copy</span>
                    </button>
                  </div>
                  <div className="space-y-3 text-zinc-300">
                    <div><span className="text-zinc-500"># Start an issue</span></div>
                    <div>$ devflow start QE-101</div>
                    <div className="pt-2"><span className="text-zinc-500"># List issues in a project</span></div>
                    <div>$ devflow list QE</div>
                    <div className="pt-2"><span className="text-zinc-500"># Mark an issue done</span></div>
                    <div>$ devflow done QE-101</div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'architecture' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-xl font-semibold text-white font-heading">Architecture basics</h3>
                  <p className="text-sm text-zinc-400 mt-1">
                    The moving parts, without the sales pitch. No uptime or latency promises here — this is a small project, and free-tier hosting can be slow to wake up.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.08] space-y-1.5">
                    <span className="font-semibold text-zinc-200 font-mono">1. Frontend cache</span>
                    <p className="text-zinc-400">Responses are cached briefly in the browser so repeat views do not refetch everything; writes clear the related entries.</p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.08] space-y-1.5">
                    <span className="font-semibold text-zinc-200 font-mono">2. Slow or sleeping backend</span>
                    <p className="text-zinc-400">Requests wait up to 60 seconds and show a waking-up notice. If the backend still does not answer, you get an honest error and can retry — real data is never silently replaced with demo data.</p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.08] space-y-1.5">
                    <span className="font-semibold text-zinc-200 font-mono">3. Auth</span>
                    <p className="text-zinc-400">The API uses token-based auth (Spring Security). Workspaces are scoped to their members.</p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.08] space-y-1.5">
                    <span className="font-semibold text-zinc-200 font-mono">4. Database</span>
                    <p className="text-zinc-400">PostgreSQL holds workspaces, projects, issues and comments. Outgoing Discord/Slack webhook settings are per-browser (localStorage), not stored on the server.</p>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'webhooks' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-xl font-semibold text-white font-heading">Discord and Slack webhooks</h3>
                  <p className="text-sm text-zinc-400 mt-1">
                    When an issue changes in this browser, DevFlow can post a message to a Discord or Slack webhook URL you provide. The configuration is saved per-browser only and is not shared with your team. Example payload:
                  </p>
                </div>
                <div className="p-6 rounded-2xl bg-[#09090b] border border-white/[0.08] font-mono text-sm space-y-3">
                  <div className="text-zinc-300">Discord — POST https://discord.com/api/webhooks/...</div>
                  <pre className="text-zinc-300 text-[13px] pt-2 overflow-x-auto">
{`{
  "username": "DevFlow Automation",
  "embeds": [{
    "title": "[QE] ISSUE CREATED",
    "description": "**QE-104:** Migrate connection pool",
    "color": 16007006,
    "fields": [
      { "name": "Priority", "value": "HIGH", "inline": true },
      { "name": "Status", "value": "TODO", "inline": true },
      { "name": "Author / Actor", "value": "Alex", "inline": true }
    ]
  }]
}`}
                  </pre>
                  <div className="text-zinc-400 font-sans text-[13px] pt-2">
                    Slack gets a Block Kit message with the same details. A custom
                    webhook URL receives the raw event instead:
                  </div>
                  <pre className="text-zinc-300 text-[13px] overflow-x-auto">
{`{
  "event": "ISSUE_CREATED",
  "eventType": "ISSUE_CREATED",
  "projectKey": "QE",
  "projectName": "DevFlow API",
  "issueKey": "QE-104",
  "issueTitle": "Migrate connection pool",
  "issuePriority": "HIGH",
  "issueStatus": "TODO",
  "authorName": "Alex"
}`}
                  </pre>
                </div>
              </div>
            )}

            {activeTab === 'api' && (
              <div className="space-y-5">
                <div>
                  <h3 className="text-xl font-semibold text-white font-heading">REST API</h3>
                  <p className="text-sm text-zinc-400 mt-1">
                    A few of the main endpoints. Requests need an auth token, except in demo mode where nothing leaves the browser.
                  </p>
                </div>
                <div className="space-y-3 font-mono text-sm">
                  <div className="p-2.5 rounded-xl bg-[#09090b] border border-white/[0.08] flex items-center justify-between">
                    <span className="text-zinc-200 font-semibold">GET</span>
                    <span className="text-zinc-300">/api/workspaces</span>
                    <span className="text-zinc-500 font-sans text-[13px]">List all workspaces</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#09090b] border border-white/[0.08] flex items-center justify-between">
                    <span className="text-zinc-200 font-semibold">POST</span>
                    <span className="text-zinc-300">/api/projects/{'{projectId}'}/issues</span>
                    <span className="text-zinc-500 font-sans text-[13px]">Create an issue in a project</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#09090b] border border-white/[0.08] flex items-center justify-between">
                    <span className="text-zinc-200 font-semibold">PATCH</span>
                    <span className="text-zinc-300">/api/issues/{'{id}'}</span>
                    <span className="text-zinc-500 font-sans text-[13px]">Update status or priority</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#09090b] border border-white/[0.08] flex items-center justify-between">
                    <span className="text-zinc-200 font-semibold">GET</span>
                    <span className="text-zinc-300">/api/projects/{'{projectId}'}/issues</span>
                    <span className="text-zinc-500 font-sans text-[13px]">List a project&apos;s issues</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#09090b] border border-white/[0.08] flex flex-wrap items-center gap-x-3 gap-y-1 justify-between">
                    <span className="text-zinc-200 font-semibold">POST</span>
                    <span className="text-zinc-300">/api/users/me/change-password</span>
                    <span className="text-zinc-500 font-sans text-[13px]">Change your password (current password required; no reset email yet)</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#09090b] border border-white/[0.08] flex flex-wrap items-center gap-x-3 gap-y-1 justify-between">
                    <span className="text-zinc-200 font-semibold">POST</span>
                    <span className="text-zinc-300">/api/workspaces/{'{id}'}/transfer-ownership</span>
                    <span className="text-zinc-500 font-sans text-[13px]">Owner hands the workspace to another member</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#09090b] border border-white/[0.08] flex flex-wrap items-center gap-x-3 gap-y-1 justify-between">
                    <span className="text-zinc-200 font-semibold">PATCH</span>
                    <span className="text-zinc-300">/api/workspaces/{'{id}'}</span>
                    <span className="text-zinc-500 font-sans text-[13px]">Rename a workspace / edit its description (owner/admin)</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#09090b] border border-white/[0.08] flex flex-wrap items-center gap-x-3 gap-y-1 justify-between">
                    <span className="text-zinc-200 font-semibold">PATCH</span>
                    <span className="text-zinc-300">/api/projects/{'{id}'}</span>
                    <span className="text-zinc-500 font-sans text-[13px]">Edit a project name/description (owner/admin; key cannot change)</span>
                  </div>
                  <div className="p-2.5 rounded-xl bg-[#09090b] border border-white/[0.08] flex flex-wrap items-center gap-x-3 gap-y-1 justify-between">
                    <span className="text-zinc-200 font-semibold">DELETE</span>
                    <span className="text-zinc-300">/api/projects/{'{id}'}</span>
                    <span className="text-zinc-500 font-sans text-[13px]">Permanently delete a project and its issues (owner/admin). No archive endpoint — archiving is browser-local</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-white/[0.08] bg-[#09090b] flex flex-wrap items-center justify-between gap-3 text-sm text-zinc-400">
          <nav aria-label="Help and legal" className="flex items-center gap-5">
            <Link href="/help" onClick={onClose} className="hover:text-white transition-colors">
              Help
            </Link>
            <Link href="/privacy" onClick={onClose} className="hover:text-white transition-colors">
              Privacy
            </Link>
            <Link href="/terms" onClick={onClose} className="hover:text-white transition-colors">
              Terms
            </Link>
          </nav>
          {onLaunchDemo && (
            <button
              onClick={() => {
                onClose();
                onLaunchDemo();
              }}
              className="px-4.5 py-2.5 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 flex items-center gap-3 font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
            >
              <span>Open demo</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
