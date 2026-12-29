'use client';

import React, { useState } from 'react';
import { GitHubActivity, GitHubRepository } from '@/types';
import { api, isDemoMode } from '@/lib/api';
import { safeExternalUrl } from '@/lib/safe-url';
import {
  GitBranch,
  Star,
  GitFork,
  RefreshCw,
  ExternalLink,
  GitCommit,
  GitPullRequest,
  CheckCircle2,
  Unlink,
  Loader2,
} from 'lucide-react';
import { toast } from 'sonner';

interface GitHubPanelProps {
  projectId: string;
  repository: GitHubRepository | null;
  activities?: GitHubActivity[];
  canManage: boolean;
  onRepoUpdated: () => void;
}

export function GitHubPanel({
  projectId,
  repository,
  activities = [],
  canManage,
  onRepoUpdated,
}: GitHubPanelProps) {
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [owner, setOwner] = useState('');
  const [name, setName] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [oneTimeSecret, setOneTimeSecret] = useState<string | null>(null);
  const demo = isDemoMode();

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!owner.trim() || !name.trim()) return;

    setConnecting(true);
    setError(null);
    try {
      const connected = await api.github.connect(projectId, {
        owner: owner.trim(),
        name: name.trim(),
        webhookSecret: webhookSecret.trim() || undefined,
      });
      // Server-returned secret is shown exactly once, here.
      setOneTimeSecret(connected?.webhookSecret || null);
      const successText = demo
        ? `Connected ${owner}/${name} in the demo (this browser only — no real GitHub link)`
        : `Connected ${owner}/${name} successfully`;
      setSuccessMsg(successText);
      toast.success(successText);
      setOwner('');
      setName('');
      setWebhookSecret('');
      onRepoUpdated();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to connect repository';
      setError(msg);
      toast.error(msg);
    } finally {
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    if (!confirm('Are you sure you want to disconnect this repository?')) return;
    try {
      await api.github.disconnect(projectId);
      setOneTimeSecret(null);
      setSuccessMsg(null);
      toast.success(demo ? 'Disconnected in the demo' : 'GitHub repository disconnected');
      onRepoUpdated();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to disconnect';
      setError(msg);
      toast.error(msg);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await api.github.sync(projectId);
      const linked = res?.newlyLinkedCommits ?? 0;
      const successText = demo
        ? `Demo sync: no real commits are fetched in the sandbox (${linked} linked).`
        : `Synced! Linked ${linked} new commit(s).`;
      setSuccessMsg(successText);
      toast.success(successText);
      onRepoUpdated();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to sync commits';
      setError(msg);
      toast.error(msg);
    } finally {
      setSyncing(false);
    }
  };

  if (!repository) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#101012] p-8">
        <div className="flex items-center gap-3 mb-2 text-zinc-100 font-semibold text-sm">
          <GitBranch className="w-5 h-5 text-zinc-400" aria-hidden="true" />
          <span>Connect GitHub Repository</span>
        </div>
        <p className="text-sm text-zinc-400 mb-4 leading-relaxed">
          Link a GitHub repository to automatically associate commit messages and pull requests referencing issue keys (e.g., <code className="font-mono text-zinc-200 bg-[#09090b] px-1.5 py-0.5 rounded border border-white/[0.08]">#API-37</code> or <code className="font-mono text-zinc-200 bg-[#09090b] px-1.5 py-0.5 rounded border border-white/[0.08]">API-37 Fix bug</code>).
          {demo && ' In the demo this connection is stored only in this browser and never talks to GitHub.'}
        </p>

        {error && (
          <div role="alert" className="mb-4 p-3 rounded-xl bg-rose-950/60 border border-rose-800/80 text-rose-300 text-sm font-mono">
            {error}
          </div>
        )}

        {canManage ? (
          <form onSubmit={handleConnect} className="space-y-4.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="repo-owner" className="block text-sm font-medium text-zinc-300 mb-1.5">Repo Owner</label>
                <input
                  id="repo-owner"
                  type="text"
                  required
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="e.g. vercel"
                  value={owner}
                  onChange={(e) => setOwner(e.target.value)}
                  className="w-full h-12 bg-[#09090b] border border-white/[0.08] rounded-xl px-4 text-sm text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-white/40 focus-visible:ring-2 focus-visible:ring-white/40 font-mono transition-colors"
                />
              </div>
              <div>
                <label htmlFor="repo-name" className="block text-sm font-medium text-zinc-300 mb-1.5">Repo Name</label>
                <input
                  id="repo-name"
                  type="text"
                  required
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="e.g. next.js"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full h-12 bg-[#09090b] border border-white/[0.08] rounded-xl px-4 text-sm text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-white/40 focus-visible:ring-2 focus-visible:ring-white/40 font-mono transition-colors"
                />
              </div>
            </div>

            <div>
              <label htmlFor="repo-secret" className="block text-sm font-medium text-zinc-300 mb-1.5">
                Webhook Secret <span className="text-zinc-500 font-normal">(Optional)</span>
              </label>
              <input
                id="repo-secret"
                type="password"
                autoComplete="off"
                placeholder="Optional HMAC webhook secret"
                value={webhookSecret}
                onChange={(e) => setWebhookSecret(e.target.value)}
                className="w-full h-12 bg-[#09090b] border border-white/[0.08] rounded-xl px-4 text-sm text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-white/40 focus-visible:ring-2 focus-visible:ring-white/40 font-mono transition-colors"
              />
            </div>

            <button
              type="submit"
              disabled={connecting}
              className="px-5 py-3 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl text-sm font-semibold transition-colors flex items-center gap-3 disabled:bg-zinc-800 disabled:text-zinc-400 disabled:hover:bg-zinc-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
            >
              {connecting && <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />}
              <span>Connect Repository</span>
            </button>
          </form>
        ) : (
          <p className="text-sm text-zinc-500 italic">
            You need Workspace Admin permissions to connect a repository.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-white/10 bg-[#101012] p-8 space-y-5">
      {/* Header & Repo Info */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-3.5 border-b border-white/[0.06]">
        <div>
          <div className="flex items-center gap-3">
            <GitBranch className="w-5 h-5 text-emerald-400" aria-hidden="true" />
            {safeExternalUrl(repository.repoUrl) ? (
              <a
                href={safeExternalUrl(repository.repoUrl) as string}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm font-mono font-semibold text-zinc-100 hover:underline flex items-center gap-1 focus-visible:outline-none rounded"
              >
                <span>{repository.repoOwner}/{repository.repoName}</span>
                <ExternalLink className="w-3 h-3 text-zinc-500" aria-hidden="true" />
              </a>
            ) : (
              <span className="text-sm font-mono font-semibold text-zinc-100">
                {repository.repoOwner}/{repository.repoName}
              </span>
            )}
            {demo && (
              <span className="text-xs font-mono px-2 py-0.5 rounded-lg bg-[#09090b] border border-white/[0.08] text-zinc-400">
                demo · this browser only
              </span>
            )}
            <span className="text-xs font-mono px-2 py-0.5 rounded-lg bg-[#09090b] border border-white/[0.08] text-zinc-400">
              branch: {repository.defaultBranch}
            </span>
          </div>

          {/* Stats */}
          <div className="flex items-center gap-5 mt-2 text-sm text-zinc-400 font-mono">
            {repository.starsCount !== undefined && repository.starsCount !== null && (
              <span className="flex items-center gap-1 tabular-nums">
                <Star className="w-3 h-3 text-amber-400" aria-hidden="true" />
                <span>{repository.starsCount.toLocaleString()}</span>
              </span>
            )}
            {repository.forksCount !== undefined && repository.forksCount !== null && (
              <span className="flex items-center gap-1 tabular-nums">
                <GitFork className="w-3 h-3 text-zinc-400" aria-hidden="true" />
                <span>{repository.forksCount.toLocaleString()}</span>
              </span>
            )}
            <span className="text-[13px] text-zinc-500 tabular-nums">
              Connected {new Date(repository.connectedAt).toLocaleDateString()}
            </span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleSync}
            disabled={syncing}
            className="px-4 py-2.5 rounded-xl bg-zinc-900/90 border border-white/[0.08] hover:border-white/20 text-sm text-zinc-200 flex items-center gap-3 font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
          >
            <RefreshCw className={`w-5 h-5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Sync Commits</span>
          </button>

          {canManage && (
            <button
              type="button"
              onClick={handleDisconnect}
              aria-label="Disconnect repository"
              className="p-2 rounded-xl bg-zinc-900/90 border border-white/[0.08] hover:border-rose-800/80 text-zinc-400 hover:text-rose-400 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
              title="Disconnect repository"
            >
              <Unlink className="w-5 h-5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {successMsg && (
        <div role="status" className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-800/80 text-emerald-300 text-sm flex items-center gap-3 font-mono">
          <CheckCircle2 className="w-5 h-5 text-emerald-400" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      {oneTimeSecret && (
        <div role="status" className="p-3 rounded-xl bg-[#09090b] border border-amber-800/60 text-sm space-y-1.5.5">
          <p className="text-amber-300 font-medium">
            Webhook secret (shown once — copy it into GitHub now):
          </p>
          <div className="flex items-center justify-between gap-3 font-mono">
            <span className="text-zinc-200 truncate">{oneTimeSecret}</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(oneTimeSecret);
                toast.success('Webhook secret copied');
              }}
              className="shrink-0 text-zinc-300 underline underline-offset-4 cursor-pointer"
            >
              Copy
            </button>
          </div>
        </div>
      )}

      {error && (
        <div role="alert" className="p-3 rounded-xl bg-rose-950/60 border border-rose-800/80 text-rose-300 text-sm font-mono">
          {error}
        </div>
      )}

      {/* Linked Activities */}
      {activities.length > 0 && (
        <div>
          <h4 className="text-xs font-mono uppercase tracking-wider text-zinc-400 mb-2.5">
            Linked GitHub Activity (<span className="tabular-nums">{activities.length}</span>)
          </h4>
          <div className="space-y-1.5.5">
            {activities.map((act) => (
              <div
                key={act.id}
                className="flex items-start justify-between gap-3 p-3 rounded-2xl bg-[#09090b] border border-white/[0.06] text-sm"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  {act.activityType === 'COMMIT' ? (
                    <GitCommit className="w-5 h-5 text-zinc-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <GitPullRequest className="w-5 h-5 text-emerald-400 flex-shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <div className="min-w-0">
                    {safeExternalUrl(act.url) ? (
                      <a
                        href={safeExternalUrl(act.url) as string}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-zinc-200 hover:underline hover:text-white truncate block"
                      >
                        {act.title}
                      </a>
                    ) : (
                      <span className="font-medium text-zinc-200 truncate block">{act.title}</span>
                    )}
                    <div className="flex items-center gap-3 text-xs text-zinc-400 font-mono mt-1">
                      <span>{act.authorName || 'Unknown'}</span>
                      <span aria-hidden="true">•</span>
                      <span>Ref: {act.externalId.substring(0, 7)}</span>
                    </div>
                  </div>
                </div>
                <span className="text-xs font-mono text-zinc-500 flex-shrink-0 tabular-nums">
                  {new Date(act.eventTimestamp).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
