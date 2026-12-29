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
  Pencil,
  Archive,
  ArchiveRestore,
  Loader2,
} from 'lucide-react';

// Archiving is browser-local only: the Project type/API has no archived
// field, so this hides the project in this browser and changes nothing
// on the server or for teammates. Signing out clears the mark.
const ARCHIVED_PROJECTS_KEY = 'devflow_archived_projects_v1';

function readArchivedProjectIds(): string[] {
  try {
    const raw = localStorage.getItem(ARCHIVED_PROJECTS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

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
  const [success, setSuccess] = useState<string | null>(null);
  const [githubLoadError, setGithubLoadError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [archived, setArchived] = useState(false);
  const [deleting, setDeleting] = useState(false);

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
    setArchived(readArchivedProjectIds().includes(projectId));
  }, [loadData, projectId]);

  const canManage = workspace?.currentUserRole === 'OWNER' || workspace?.currentUserRole === 'ADMIN';

  const startEditing = () => {
    if (!project) return;
    setEditName(project.name);
    setEditDescription(project.description || '');
    setEditing(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) return;
    setSavingEdit(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await api.projects.update(projectId, {
        name: editName.trim(),
        description: editDescription.trim(),
      });
      setProject(updated);
      setEditing(false);
      setSuccess('Project updated. The project key and issue keys do not change.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update project');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleArchive = () => {
    const next = !archived;
    try {
      const ids = readArchivedProjectIds();
      const updated = next
        ? Array.from(new Set([...ids, projectId]))
        : ids.filter((id) => id !== projectId);
      localStorage.setItem(ARCHIVED_PROJECTS_KEY, JSON.stringify(updated));
    } catch {
      setError('Could not save the archive mark — browser storage is unavailable.');
      return;
    }
    setArchived(next);
    setError(null);
    setSuccess(
      next
        ? 'Archived in this browser. It is hidden from your workspace list here; nothing changed on the server and your team still sees it. Signing out clears the mark.'
        : 'Unarchived. This project shows in your workspace list in this browser again.'
    );
  };

  const handleDeleteProject = async () => {
    if (!project) return;
    if (
      !confirm(
        `Permanently delete "${project.name}" (${project.key}) and all ${project.totalIssues} of its issues, comments, and labels? ` +
          'This deletes it for every workspace member and cannot be undone. ' +
          'To only hide it in this browser, cancel and use Archive instead.'
      )
    ) {
      return;
    }
    setDeleting(true);
    setError(null);
    try {
      await api.projects.delete(projectId);
      // Drop any local archive mark for the deleted project.
      try {
        localStorage.setItem(
          ARCHIVED_PROJECTS_KEY,
          JSON.stringify(readArchivedProjectIds().filter((id) => id !== projectId))
        );
      } catch {
        // Storage unavailable: the mark is harmless and clears on sign-out.
      }
      if (workspace) router.push(`/workspaces/${workspace.id}`);
      else router.push('/dashboard');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete project');
      setDeleting(false);
    }
  };

  if (loading && !project) {
    return (
      <div className="w-full max-w-[1500px] mx-auto px-6 sm:px-10 lg:px-12 py-12 space-y-6 bg-[#09090b]">
        <div className="pb-6 border-b border-white/[0.08] space-y-4">
          <div className="h-4 bg-[#101012] rounded w-36" />
          <div className="flex justify-between items-center">
            <div className="h-11 bg-[#101012] rounded-xl w-56" />
            <div className="h-12 bg-[#101012] rounded-xl w-32" />
          </div>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-5">
          <div className="h-24 bg-[#101012] border border-white/[0.08] rounded-2xl" />
          <div className="h-24 bg-[#101012] border border-white/[0.08] rounded-2xl" />
          <div className="h-24 bg-[#101012] border border-white/[0.08] rounded-2xl" />
          <div className="h-24 bg-[#101012] border border-white/[0.08] rounded-2xl" />
        </div>
        <div className="h-64 bg-[#101012] border border-white/[0.08] rounded-2xl" />
      </div>
    );
  }

  if (!project) {
    return (
      <div className="max-w-4xl mx-auto px-5 py-12 text-center">
        <p className="text-base text-zinc-400">{error || 'Project not found.'}</p>
        {error && (
          <button
            type="button"
            onClick={loadData}
            className="mt-4 mr-4 px-4 py-2.5 rounded-xl bg-white text-zinc-950 text-sm font-semibold cursor-pointer"
          >
            Retry
          </button>
        )}
        <Link href="/dashboard" className="mt-4 inline-block text-sm font-mono text-zinc-300 underline">
          Back to Dashboard
        </Link>
      </div>
    );
  }

  const completionPercent = project.totalIssues > 0
    ? Math.round((project.doneIssues / project.totalIssues) * 100)
    : 0;

  return (
    <div className="w-full max-w-[1500px] mx-auto px-6 sm:px-10 lg:px-12 py-12 space-y-6 bg-[#09090b]">
      {/* Breadcrumb & Header */}
      <div className="pb-6 border-b border-white/[0.08]">
        <div className="flex items-center gap-3 text-sm font-mono text-zinc-500 mb-2">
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

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div>
            <div className="flex flex-wrap items-center gap-4 min-w-0">
              <h1 className="text-3xl font-semibold tracking-tight text-white">{project.name}</h1>
              <span className="font-mono text-sm font-semibold px-2 py-0.5 rounded-lg bg-[#101012] text-zinc-300 border border-white/[0.08]">
                {project.key}
              </span>
              {project.githubConnected && (
                <span className="flex items-center gap-3 text-sm text-zinc-300 bg-white/[0.03] px-2 py-0.5 rounded-lg border border-white/[0.08]">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                  <span>GitHub linked</span>
                </span>
              )}
              {archived && (
                <span className="flex items-center gap-2 text-sm text-zinc-300 bg-white/[0.03] px-2 py-0.5 rounded-lg border border-white/[0.08]">
                  <Archive className="w-4 h-4" aria-hidden="true" />
                  <span>Archived in this browser</span>
                </span>
              )}
            </div>
            {project.description && (
              <p className="text-sm text-zinc-400 mt-1 max-w-2xl">{project.description}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setWebhookModalOpen(true)}
              className="h-12 px-4.5 bg-white/[0.03] hover:bg-white/[0.06] text-zinc-200 border border-white/[0.08] hover:border-white/[0.16] rounded-xl text-sm font-mono font-medium transition-colors motion-reduce:transition-none duration-150 flex items-center gap-3 cursor-pointer"
              title="View Inbound GitHub Webhook Setup"
            >
              <Webhook className="w-5 h-5 text-zinc-400" aria-hidden="true" />
              <span>Inbound Webhooks</span>
            </button>

            <Link
              href={`/projects/${project.id}/issues`}
              className="h-12 px-5 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl text-sm font-semibold transition-colors motion-reduce:transition-none duration-150 flex items-center gap-3 cursor-pointer"
            >
              <Kanban className="w-5 h-5" aria-hidden="true" />
              <span>Issues &amp; Board</span>
              <ArrowRight className="w-5 h-5" aria-hidden="true" />
            </Link>

            {canManage && (
              <button
                type="button"
                onClick={startEditing}
                aria-expanded={editing}
                className="h-12 px-4 bg-white/[0.03] hover:bg-white/[0.06] text-zinc-200 border border-white/[0.08] hover:border-white/[0.16] rounded-xl text-sm font-medium transition-colors flex items-center gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                <Pencil className="w-5 h-5 text-zinc-400" aria-hidden="true" />
                <span>Edit project</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleToggleArchive}
              aria-pressed={archived}
              title="Browser-local only: hides this project in this browser; your team still sees it"
              className="h-12 px-4 bg-white/[0.03] hover:bg-white/[0.06] text-zinc-200 border border-white/[0.08] hover:border-white/[0.16] rounded-xl text-sm font-medium transition-colors flex items-center gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              {archived ? (
                <ArchiveRestore className="w-5 h-5 text-zinc-400" aria-hidden="true" />
              ) : (
                <Archive className="w-5 h-5 text-zinc-400" aria-hidden="true" />
              )}
              <span>{archived ? 'Unarchive' : 'Archive'}</span>
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-xl bg-[#101012] border border-white/[0.08] text-zinc-200 text-sm">
          {error}
        </div>
      )}

      {success && (
        <div role="status" className="flex items-start gap-3.5 p-3.5 rounded-xl bg-[#101012] border border-white/[0.08] text-zinc-300 text-base">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" aria-hidden="true" />
          <span>{success}</span>
        </div>
      )}

      {/* Edit project (owner/admin). Key is fixed: issue keys use it. */}
      {canManage && editing && (
        <form
          onSubmit={handleSaveEdit}
          className="bg-[#101012] border border-white/[0.08] rounded-2xl p-7 space-y-5"
        >
          <div>
            <h2 className="text-base font-semibold text-white">Edit project</h2>
            <p className="text-sm text-zinc-400 mt-1">
              Name and description are shown to every workspace member. The project
              key <span className="font-mono text-zinc-300">{project.key}</span> cannot
              be changed, so existing issue keys stay valid.
            </p>
          </div>
          <div className="max-w-lg space-y-5">
            <div>
              <label htmlFor="project-edit-name" className="block text-sm font-medium text-zinc-300 mb-1.5">
                Project name
              </label>
              <input
                id="project-edit-name"
                type="text"
                required
                autoComplete="off"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full h-12 bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] rounded-xl px-4 text-base text-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
              />
            </div>
            <div>
              <label htmlFor="project-edit-description" className="block text-sm font-medium text-zinc-300 mb-1.5">
                Description <span className="font-normal text-zinc-500">(optional)</span>
              </label>
              <textarea
                id="project-edit-description"
                rows={3}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                placeholder="What is this project for?"
                className="w-full bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] rounded-xl p-3 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 resize-none transition-colors"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={savingEdit || !editName.trim()}
              className="h-12 px-5 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl text-sm font-semibold transition-all flex items-center gap-3 disabled:bg-zinc-800 disabled:text-zinc-400 disabled:hover:bg-zinc-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              {savingEdit && <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />}
              <span>{savingEdit ? 'Saving…' : 'Save project'}</span>
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="h-12 px-5 rounded-xl text-sm font-medium text-zinc-300 hover:text-white hover:bg-white/[0.04] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Metrics Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-5">
        <div className="bg-[#101012] border border-white/[0.08] rounded-2xl p-6">
          <div className="text-sm text-zinc-500 mb-1.5 flex items-center gap-3">
            <FolderGit2 className="w-5 h-5 text-zinc-400" />
            <span>Total Issues</span>
          </div>
          <div className="text-3xl font-semibold text-zinc-100 tabular-nums">
            {project.totalIssues}
          </div>
        </div>

        <div className="bg-[#101012] border border-white/[0.08] rounded-2xl p-6">
          <div className="text-sm text-zinc-500 mb-1.5 flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-zinc-300" aria-hidden="true" />
            <span>Open Issues</span>
          </div>
          <div className="text-3xl font-semibold text-zinc-100 tabular-nums">
            {project.openIssues}
          </div>
        </div>

        <div className="bg-[#101012] border border-white/[0.08] rounded-2xl p-6">
          <div className="text-sm text-zinc-500 mb-1.5 flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-zinc-300" aria-hidden="true" />
            <span>Completed</span>
          </div>
          <div className="text-3xl font-semibold text-zinc-100 tabular-nums">
            {project.doneIssues}
          </div>
        </div>

        <div className="bg-[#101012] border border-white/[0.08] rounded-2xl p-6">
          <div className="text-sm text-zinc-500 mb-1.5 flex items-center gap-3">
            <Clock className="w-5 h-5 text-zinc-400" aria-hidden="true" />
            <span>Completion Rate</span>
          </div>
          <div className="text-3xl font-semibold text-zinc-100 tabular-nums">
            {completionPercent}%
          </div>
        </div>
      </div>

      {/* GitHub Integration Panel */}
      <div className="space-y-4">
        <h2 className="text-base font-medium text-zinc-200 flex items-center gap-3">
          <GitBranch className="w-5 h-5 text-zinc-300" />
          <span>GitHub Integration</span>
        </h2>
        {githubLoadError ? (
          <div role="alert" className="rounded-2xl border border-rose-900/60 bg-[#101012] p-6 text-sm text-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <span>GitHub connection status could not be loaded: {githubLoadError}</span>
            <button
              type="button"
              onClick={loadData}
              className="shrink-0 px-4 py-2.5 rounded-xl bg-white text-zinc-950 text-sm font-semibold cursor-pointer"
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
      <div className="space-y-4">
        <WebhookSettingsCard
          projectId={projectId}
          projectKey={project.key}
          projectName={project.name}
          canManage={canManage}
        />
      </div>

      {/* Archive vs delete, stated plainly. Archive is local; delete is real. */}
      <div className="border border-white/[0.08] bg-[#101012] rounded-2xl p-7 space-y-5">
        <div>
          <h2 className="text-base font-semibold text-white">Archive or delete</h2>
          <p className="text-sm text-zinc-400 mt-1 max-w-2xl">
            <strong className="text-zinc-200">Archive</strong> only hides this
            project in this browser — there is no archived state on the server, your
            team still sees it, and signing out clears the mark.{' '}
            <strong className="text-zinc-200">Delete</strong> permanently removes
            the project and all its issues, comments, and labels for every member,
            with no undo.
            {!canManage && ' Only workspace owners/admins can delete a project.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleToggleArchive}
            aria-pressed={archived}
            className="h-12 px-5 bg-white/[0.04] hover:bg-white/[0.08] text-zinc-200 border border-white/[0.08] rounded-xl text-sm font-medium transition-colors flex items-center gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          >
            {archived ? (
              <ArchiveRestore className="w-5 h-5" aria-hidden="true" />
            ) : (
              <Archive className="w-5 h-5" aria-hidden="true" />
            )}
            <span>{archived ? 'Unarchive in this browser' : 'Archive in this browser'}</span>
          </button>
          {canManage && (
            <button
              type="button"
              onClick={handleDeleteProject}
              disabled={deleting}
              className="h-12 px-5 bg-transparent hover:bg-white/[0.04] text-rose-300 border border-rose-900/60 rounded-xl text-sm font-medium transition-colors flex items-center gap-3 disabled:text-zinc-500 disabled:border-white/[0.08] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              {deleting ? (
                <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="w-5 h-5" aria-hidden="true" />
              )}
              <span>{deleting ? 'Deleting…' : 'Delete project permanently'}</span>
            </button>
          )}
        </div>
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
