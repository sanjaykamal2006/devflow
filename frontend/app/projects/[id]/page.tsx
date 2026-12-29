'use client';

import React, { useEffect, useState, use, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Project, GitHubRepository, Workspace } from '@/types';
import { api, ApiError } from '@/lib/api';
import { GitHubPanel } from '@/components/GitHubPanel';
import { WebhookSettingsCard } from '@/components/WebhookSettingsCard';
import { GitHubWebhookModal } from '@/components/GitHubWebhookModal';
import {
  Kanban,
  CheckCircle2,
  Clock,
  AlertCircle,
  ArrowRight,
  GitBranch,
  Trash2,
  FolderGit2,
  Webhook,
} from 'lucide-react';

export default function ProjectOverviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const projectId = resolvedParams.id;
  const router = useRouter();

  const [project, setProject] = useState<Project | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [gitHubRepo, setGitHubRepo] = useState<GitHubRepository | null>(null);
  const [webhookModalOpen, setWebhookModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [githubLoadError, setGithubLoadError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const proj = await api.projects.get(projectId);
      setProject(proj);

      const ws = await api.workspaces.get(proj.workspaceId);
      setWorkspace(ws);

      try {
        const repo = await api.github.getRepo(projectId);
        setGitHubRepo(repo);
        setGithubLoadError(null);
      } catch (err: unknown) {
        setGitHubRepo(null);
        // 404 = simply not connected. Anything else is a real failure and
        // must not masquerade as "not connected".
        if (!(err instanceof ApiError && err.status === 404)) {
          setGithubLoadError(
            err instanceof Error ? err.message : 'Could not load GitHub connection status.'
          );
        } else {
          setGithubLoadError(null);
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load project');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const canManage = workspace?.currentUserRole === 'OWNER' || workspace?.currentUserRole === 'ADMIN';

  const handleDeleteProject = async () => {
    if (!confirm('Are you sure you want to delete this project and all its issues?')) return;
    try {
      await api.projects.delete(projectId);
      if (workspace) router.push(`/workspaces/${workspace.id}`);
      else router.push('/dashboard');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete project');
    }
  };

  if (loading && !project) {
    return (
      <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 bg-[#09090b]">
        <div className="pb-6 border-b border-white/[0.08] space-y-3">
          <div className="h-4 bg-[#101012] rounded w-36" />
          <div className="flex justify-between items-center">
            <div className="h-8 bg-[#101012] rounded-lg w-56" />
            <div className="h-9 bg-[#101012] rounded-lg w-32" />
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <div className="h-24 bg-[#101012] border border-white/[0.08] rounded-xl" />
          <div className="h-24 bg-[#101012] border border-white/[0.08] rounded-xl" />
          <div className="h-24 bg-[#101012] border border-white/[0.08] rounded-xl" />
          <div className="h-24 bg-[#101012] border border-white/[0.08] rounded-xl" />
        </div>
        <div className="h-64 bg-[#101012] border border-white/[0.08] rounded-xl" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-12 text-center">
        <p className="text-sm text-zinc-400">{error || 'Project not found.'}</p>
        {error && (
          <button
            type="button"
            onClick={loadData}
            className="mt-4 mr-4 px-3 py-1.5 rounded-lg bg-white text-zinc-950 text-xs font-semibold cursor-pointer"
          >
            Retry
          </button>
        )}
        <Link href="/dashboard" className="mt-4 inline-block text-xs font-mono text-zinc-300 underline">
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const completionPercent = project.totalIssues > 0
    ? Math.round((project.doneIssues / project.totalIssues) * 100)
    : 0;

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6 bg-[#09090b]">
      {/* Breadcrumb & Header */}
      <div className="pb-6 border-b border-white/[0.08]">
        <div className="flex items-center gap-2 text-xs font-mono text-zinc-500 mb-2">
          {workspace && (
            <>
              <Link href={`/workspaces/${workspace.id}`} className="hover:text-zinc-300 transition-colors">
                {workspace.name}
              </Link>
              <span>/</span>
            </>
          )}
          <span className="text-zinc-200 font-semibold">{project.key}</span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3 min-w-0">
              <h1 className="text-2xl font-semibold tracking-tight text-white">{project.name}</h1>
              <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded-md bg-[#101012] text-zinc-300 border border-white/[0.08]">
                {project.key}
              </span>
              {project.githubConnected && (
                <span className="flex items-center gap-1.5 text-xs text-zinc-300 bg-white/[0.03] px-2 py-0.5 rounded-md border border-white/[0.08]">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                  <span>GitHub linked</span>
                </span>
              )}
            </div>
            {project.description && (
              <p className="text-xs text-zinc-400 mt-1 max-w-2xl">{project.description}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setWebhookModalOpen(true)}
              className="h-9 px-3.5 bg-white/[0.03] hover:bg-white/[0.06] text-zinc-200 border border-white/[0.08] hover:border-white/[0.16] rounded-lg text-xs font-mono font-medium transition-colors motion-reduce:transition-none duration-150 flex items-center gap-2 cursor-pointer"
              title="View Inbound GitHub Webhook Setup"
            >
              <Webhook className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
              <span>Inbound Webhooks</span>
            </button>

            <Link
              href={`/projects/${project.id}/issues`}
              className="h-9 px-4 bg-white hover:bg-zinc-200 text-zinc-950 rounded-lg text-xs font-semibold transition-colors motion-reduce:transition-none duration-150 flex items-center gap-2 cursor-pointer"
            >
              <Kanban className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Issues &amp; Board</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>

            {canManage && (
              <button
                type="button"
                onClick={handleDeleteProject}
                aria-label="Delete project"
                className="h-9 w-9 flex items-center justify-center rounded-lg bg-white/[0.03] border border-white/[0.08] hover:border-white/[0.16] text-zinc-400 hover:text-zinc-300 transition-colors cursor-pointer"
                title="Delete project"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-lg bg-[#101012] border border-white/[0.08] text-zinc-200 text-xs font-mono">
          {error}
        </div>
      )}

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-[#101012] border border-white/[0.08] rounded-xl p-4">
          <div className="text-xs text-zinc-500 mb-1.5 flex items-center gap-1.5">
            <FolderGit2 className="w-3.5 h-3.5 text-zinc-400" />
            <span>Total Issues</span>
          </div>
          <div className="text-2xl font-semibold text-zinc-100 tabular-nums">
            {project.totalIssues}
          </div>
        </div>

        <div className="bg-[#101012] border border-white/[0.08] rounded-xl p-4">
          <div className="text-xs text-zinc-500 mb-1.5 flex items-center gap-1.5">
            <AlertCircle className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
            <span>Open Issues</span>
          </div>
          <div className="text-2xl font-semibold text-zinc-100 tabular-nums">
            {project.openIssues}
          </div>
        </div>

        <div className="bg-[#101012] border border-white/[0.08] rounded-xl p-4">
          <div className="text-xs text-zinc-500 mb-1.5 flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-zinc-300" aria-hidden="true" />
            <span>Completed</span>
          </div>
          <div className="text-2xl font-semibold text-zinc-100 tabular-nums">
            {project.doneIssues}
          </div>
        </div>

        <div className="bg-[#101012] border border-white/[0.08] rounded-xl p-4">
          <div className="text-xs text-zinc-500 mb-1.5 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
            <span>Completion Rate</span>
          </div>
          <div className="text-2xl font-semibold text-zinc-100 tabular-nums">
            {completionPercent}%
          </div>
        </div>
      </div>

      {/* GitHub Integration Panel */}
      <div className="space-y-3">
        <h2 className="text-sm font-medium text-zinc-200 flex items-center gap-2">
          <GitBranch className="w-3.5 h-3.5 text-zinc-300" />
          <span>GitHub Integration</span>
        </h2>
        {githubLoadError ? (
          <div role="alert" className="rounded-xl border border-rose-900/60 bg-[#101012] p-4 text-xs text-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span>GitHub connection status could not be loaded: {githubLoadError}</span>
            <button
              type="button"
              onClick={loadData}
              className="shrink-0 px-3 py-1.5 rounded-lg bg-white text-zinc-950 text-xs font-semibold cursor-pointer"
            >
              Retry
            </button>
          </div>
        ) : (
          <GitHubPanel
            projectId={projectId}
            repository={gitHubRepo}
            canManage={canManage}
            onRepoUpdated={loadData}
          />
        )}
      </div>

      {/* Webhook Notifications Panel */}
      <div className="space-y-3">
        <WebhookSettingsCard
          projectId={projectId}
          projectKey={project.key}
          projectName={project.name}
          canManage={canManage}
        />
      </div>

      {/* Inbound GitHub Webhook Setup Modal */}
      {project && (
        <GitHubWebhookModal
          isOpen={webhookModalOpen}
          onClose={() => setWebhookModalOpen(false)}
          projectName={project.name}
          projectKey={project.key}
        />
      )}
    </div>
  );
}
