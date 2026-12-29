'use client';

import React, { useEffect, useState, use, useCallback } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Project, Workspace, WorkspaceMember, WorkspaceRole } from '@/types';
import { api } from '@/lib/api';
import { CreateProjectModal } from '@/components/CreateProjectModal';
import {
  FolderGit2,
  Users,
  Plus,
  ArrowRight,
  Shield,
  Loader2,
  Trash2,
  UserPlus,
  GitBranch,
  ArrowLeftRight,
  Pencil,
  Archive,
} from 'lucide-react';

// Browser-local archive marks (see project page). There is no archived
// field on the server, so this only hides projects in this browser.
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

export default function WorkspaceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const workspaceId = resolvedParams.id;
  const { user, isDemo } = useAuth();
  const router = useRouter();

  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'projects' | 'members'>('projects');
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<WorkspaceRole>('MEMBER');
  const [inviting, setInviting] = useState(false);
  const [transferTargetId, setTransferTargetId] = useState('');
  const [transferring, setTransferring] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [editingWorkspace, setEditingWorkspace] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [archivedIds, setArchivedIds] = useState<string[]>([]);
  const [showArchived, setShowArchived] = useState(false);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [wsData, projData, memData] = await Promise.all([
        api.workspaces.get(workspaceId),
        api.projects.list(workspaceId),
        api.workspaces.getMembers(workspaceId),
      ]);
      setWorkspace(wsData);
      setProjects(projData);
      setMembers(memData);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load workspace');
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    loadData();
    setArchivedIds(readArchivedProjectIds());
    if (window.location.hash === '#invite') setActiveTab('members');
  }, [loadData]);

  const canManage = workspace?.currentUserRole === 'OWNER' || workspace?.currentUserRole === 'ADMIN';
  const isOwner = workspace?.currentUserRole === 'OWNER';

  const archivedProjects = projects.filter((p) => archivedIds.includes(p.id));
  const visibleProjects = showArchived
    ? projects
    : projects.filter((p) => !archivedIds.includes(p.id));

  const startEditingWorkspace = () => {
    if (!workspace) return;
    setEditName(workspace.name);
    setEditDescription(workspace.description || '');
    setEditingWorkspace(true);
  };

  const handleRenameWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editName.trim()) return;
    setRenaming(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await api.workspaces.update(workspaceId, {
        name: editName.trim(),
        description: editDescription.trim(),
      });
      setWorkspace(updated);
      setEditingWorkspace(false);
      setSuccess(
        isDemo
          ? 'Workspace renamed in the demo (this browser only).'
          : 'Workspace renamed. Members will see the new name.'
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to rename workspace');
    } finally {
      setRenaming(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;

    setInviting(true);
    setError(null);
    setSuccess(null);

    try {
      await api.workspaces.addMember(workspaceId, {
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      // Generic anti-enumeration response; refresh the real member list.
      const refreshed = await api.workspaces.getMembers(workspaceId).catch(() => null);
      if (refreshed) setMembers(refreshed);
      setInviteEmail('');
      setSuccess('If that account exists, it has been added to the workspace.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to invite member');
    } finally {
      setInviting(false);
    }
  };

  const handleRoleChange = async (targetUserId: string, newRole: WorkspaceRole) => {
    try {
      await api.workspaces.updateMemberRole(workspaceId, targetUserId, { role: newRole });
      setMembers((prev) =>
        prev.map((m) => (m.user.id === targetUserId ? { ...m, role: newRole } : m))
      );
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to change role');
    }
  };

  const handleRemoveMember = async (targetUserId: string) => {
    if (!confirm('Are you sure you want to remove this member?')) return;
    try {
      await api.workspaces.removeMember(workspaceId, targetUserId);
      setMembers((prev) => prev.filter((m) => m.user.id !== targetUserId));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to remove member');
    }
  };

  // Ownership can only go to an existing member other than the owner.
  const transferTargets = members.filter(
    (m) => m.role !== 'OWNER' && m.user.id !== user?.id
  );

  const handleTransferOwnership = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = transferTargets.find((m) => m.user.id === transferTargetId);
    if (!target) return;
    if (
      !confirm(
        `Transfer ownership of "${workspace?.name}" to ${target.user.fullName} (${target.user.email})? ` +
          'You will no longer be the owner and will lose owner-only actions such as deleting this workspace. ' +
          'Only the new owner can transfer it back.'
      )
    ) {
      return;
    }

    setTransferring(true);
    setError(null);
    setSuccess(null);
    try {
      await api.workspaces.transferOwnership(workspaceId, { userId: target.user.id });
      setTransferTargetId('');
      setSuccess(`Ownership transferred to ${target.user.fullName}.`);
      // Show the resulting roles from the server, not a local guess at
      // what role the previous owner ends up with.
      try {
        const [wsData, memData] = await Promise.all([
          api.workspaces.get(workspaceId),
          api.workspaces.getMembers(workspaceId),
        ]);
        setWorkspace(wsData);
        setMembers(memData);
      } catch {
        setError(
          'Ownership was transferred, but the workspace could not be refreshed. Reload the page to see the current roles.'
        );
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to transfer ownership');
    } finally {
      setTransferring(false);
    }
  };

  const handleDeleteWorkspace = async () => {
    if (!confirm('Are you sure you want to PERMANENTLY delete this workspace and all its projects and issues?')) return;
    try {
      await api.workspaces.delete(workspaceId);
      router.push('/dashboard');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to delete workspace');
    }
  };

  if (loading && !workspace) {
    return (
      <div className="w-full max-w-[1500px] mx-auto px-6 sm:px-10 lg:px-12 py-12 space-y-6">
        <div className="h-12 bg-white/[0.06] rounded-xl w-64" />
        <div className="flex gap-5 border-b border-white/[0.08] pb-3">
          <div className="h-5 bg-white/[0.06] rounded w-24" />
          <div className="h-5 bg-white/[0.06] rounded w-24" />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          <div className="h-44 bg-[#101012] border border-white/[0.08] rounded-2xl p-7" />
          <div className="h-44 bg-[#101012] border border-white/[0.08] rounded-2xl p-7" />
          <div className="h-44 bg-[#101012] border border-white/[0.08] rounded-2xl p-7" />
        </div>
      </div>
    );
  }

  if (!workspace) {
    return (
      <div className="max-w-4xl mx-auto px-5 py-12 text-center">
        <p className="text-base text-zinc-400">{error || 'Workspace not found.'}</p>
        {error && (
          <button
            type="button"
            onClick={loadData}
            className="mt-4 mr-4 px-4 py-2.5 rounded-xl bg-white text-zinc-950 text-sm font-semibold cursor-pointer"
          >
            Retry
          </button>
        )}
        <Link href="/dashboard" className="mt-4 inline-block text-base text-zinc-300 underline underline-offset-4 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40">
          Back to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1500px] mx-auto px-6 sm:px-10 lg:px-12 py-12 space-y-6">
      {/* Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 pb-6 border-b border-white/[0.08]">
        <div>
          <nav aria-label="Breadcrumb" className="flex items-center gap-3 text-sm text-zinc-500 mb-2">
            <Link href="/dashboard" className="hover:text-zinc-200 transition-colors">Dashboard</Link>
            <span>/</span><span className="text-zinc-200">{workspace.name}</span>
          </nav>
          <div className="flex items-center gap-4">
            <h1 className="text-3xl font-bold tracking-tight text-white">{workspace.name}</h1>
            <span className="flex items-center gap-3 px-2 py-0.5 rounded-lg text-sm font-medium bg-white/[0.04] border border-white/[0.08] text-zinc-300">
              <Shield className="w-3 h-3 text-zinc-400" aria-hidden="true" />
              <span>{workspace.currentUserRole}</span>
            </span>
          </div>
          {workspace.description && (
            <p className="text-sm text-zinc-400 mt-1.5 max-w-2xl">{workspace.description}</p>
          )}
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-3 self-start sm:self-auto">
            <button
              type="button"
              onClick={startEditingWorkspace}
              aria-expanded={editingWorkspace}
              className="h-12 px-5 bg-white/[0.04] hover:bg-white/[0.08] text-zinc-200 border border-white/[0.08] rounded-xl text-base font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 transition-colors flex items-center gap-3 cursor-pointer"
            >
              <Pencil className="w-5 h-5" aria-hidden="true" />
              <span>Rename workspace</span>
            </button>
            <button
              type="button"
              onClick={() => setCreateProjectOpen(true)}
              className="h-12 px-5 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl text-base font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400 transition-all duration-150 flex items-center gap-3 cursor-pointer"
            >
              <Plus className="w-5 h-5" aria-hidden="true" />
              <span>New Project</span>
            </button>
          </div>
        )}
      </div>

      {/* Rename / edit description (owner/admin) */}
      {canManage && editingWorkspace && (
        <form
          onSubmit={handleRenameWorkspace}
          className="bg-[#101012] border border-white/[0.08] rounded-2xl p-7 space-y-5"
        >
          <div>
            <h2 className="text-base font-semibold text-white">Workspace settings</h2>
            <p className="text-sm text-zinc-400 mt-1">
              The name and description are shown to every member of this workspace.
              Renaming does not change project keys or issue keys.
            </p>
          </div>
          <div className="max-w-lg space-y-5">
            <div>
              <label htmlFor="workspace-edit-name" className="block text-sm font-medium text-zinc-300 mb-1.5">
                Workspace name
              </label>
              <input
                id="workspace-edit-name"
                type="text"
                required
                autoComplete="off"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full h-12 bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] rounded-xl px-4 text-base text-zinc-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
              />
            </div>
            <div>
              <label htmlFor="workspace-edit-description" className="block text-sm font-medium text-zinc-300 mb-1.5">
                Description <span className="font-normal text-zinc-500">(optional)</span>
              </label>
              <textarea
                id="workspace-edit-description"
                rows={3}
                value={editDescription}
                onChange={(e) => setEditDescription(e.target.value)}
                placeholder="What is this workspace for?"
                className="w-full bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] rounded-xl p-3 text-base text-zinc-100 placeholder-zinc-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 resize-none transition-colors"
              />
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={renaming || !editName.trim()}
              className="h-12 px-5 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl text-sm font-semibold transition-all flex items-center gap-3 disabled:bg-zinc-800 disabled:text-zinc-400 disabled:hover:bg-zinc-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              {renaming && <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />}
              <span>{renaming ? 'Saving…' : 'Save workspace'}</span>
            </button>
            <button
              type="button"
              onClick={() => setEditingWorkspace(false)}
              className="h-12 px-5 rounded-xl text-sm font-medium text-zinc-300 hover:text-white hover:bg-white/[0.04] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-3.5 p-3.5 rounded-xl bg-[#101012] border border-white/[0.08] text-zinc-300 text-base">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div role="status" className="flex items-start gap-3.5 p-3.5 rounded-xl bg-[#101012] border border-white/[0.08] text-zinc-300 text-base">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" aria-hidden="true" />
          <span>{success}</span>
        </div>
      )}

      {/* Tactile Segmented Tabs */}
      <div className="flex items-center gap-1 p-1 bg-[#101012] border border-white/[0.08] rounded-xl max-w-fit text-base font-medium" role="tablist" aria-label="Workspace tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'projects'}
          onClick={() => setActiveTab('projects')}
          className={`px-4 py-2.5 rounded-lg flex items-center gap-3 transition-colors cursor-pointer ${
            activeTab === 'projects'
              ? 'bg-white/[0.08] text-white'
              : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
          }`}
        >
          <FolderGit2 className="w-5 h-5" aria-hidden="true" />
          <span>Projects (<span className="tabular-nums">{projects.length}</span>)</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'members'}
          onClick={() => setActiveTab('members')}
          className={`px-4 py-2.5 rounded-lg flex items-center gap-3 transition-colors cursor-pointer ${
            activeTab === 'members'
              ? 'bg-white/[0.08] text-white'
              : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
          }`}
        >
          <Users className="w-5 h-5" aria-hidden="true" />
          <span>Team Members (<span className="tabular-nums">{members.length}</span>)</span>
        </button>
      </div>

      {/* Tab: Projects */}
      {activeTab === 'projects' && (
        <div className="pt-2">
          {archivedProjects.length > 0 && (
            <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-zinc-400">
              <span className="flex items-center gap-2">
                <Archive className="w-4 h-4" aria-hidden="true" />
                {archivedProjects.length} archived in this browser
                {showArchived ? ' (shown below)' : ' (hidden)'} — archiving is
                browser-local; your team still sees these projects.
              </span>
              <button
                type="button"
                onClick={() => setShowArchived((v) => !v)}
                aria-pressed={showArchived}
                className="text-zinc-200 underline underline-offset-4 hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded-sm"
              >
                {showArchived ? 'Hide archived' : 'Show archived'}
              </button>
            </div>
          )}
          {visibleProjects.length === 0 ? (
            <div className="border border-dashed border-white/[0.08] rounded-2xl p-8 sm:p-12 text-center">
              <FolderGit2 className="w-11 h-11 text-zinc-600 mx-auto mb-3" aria-hidden="true" />
              <h3 className="text-base font-semibold text-zinc-200">
                {projects.length === 0 ? 'No projects yet' : 'All projects are archived in this browser'}
              </h3>
              <p className="text-sm text-zinc-500 mt-1 max-w-sm mx-auto">
                {projects.length === 0 ? (
                  <>
                    Create a project (like <span className="font-mono text-zinc-400">API</span> or{' '}
                    <span className="font-mono text-zinc-400">WEB</span>) to organize issues and track development work.
                  </>
                ) : (
                  'Use “Show archived” above to see them again, or open one to unarchive it.'
                )}
              </p>
              {canManage && (
                <button
                  type="button"
                  onClick={() => setCreateProjectOpen(true)}
                  className="mt-4 px-5 py-3 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl text-base font-medium inline-flex items-center gap-3 transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                >
                  <Plus className="w-5 h-5" aria-hidden="true" />
                  <span>Create Project</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {visibleProjects.map((proj) => {
                const percentDone = proj.totalIssues > 0 ? Math.round((proj.doneIssues / proj.totalIssues) * 100) : 0;
                return (
                  <Link
                    key={proj.id}
                    href={`/projects/${proj.id}/issues`}
                    className="bg-[#101012] border border-white/[0.08] rounded-2xl p-7 hover:border-white/[0.16] transition-colors flex flex-col justify-between group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <div className="min-w-0">
                          <span className="font-mono text-sm font-medium px-2 py-0.5 rounded-lg bg-white/[0.04] text-zinc-300 border border-white/[0.08] mb-2 inline-block">
                            {proj.key}
                          </span>
                          <h3 className="text-lg font-semibold text-zinc-100 group-hover:text-white truncate">
                            {proj.name}
                          </h3>
                          {archivedIds.includes(proj.id) && (
                            <span className="mt-1 inline-flex items-center gap-1.5 text-[13px] text-zinc-400">
                              <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                              Archived in this browser
                            </span>
                          )}
                        </div>
                        {proj.githubConnected && (
                          <span className="flex items-center gap-3 text-[13px] text-zinc-400 bg-white/[0.04] px-2 py-0.5 rounded-lg border border-white/[0.08]" title="Connected to GitHub">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                            <GitBranch className="w-3 h-3" aria-hidden="true" />
                            <span>GitHub</span>
                          </span>
                        )}
                      </div>

                      <p className="text-sm text-zinc-400 line-clamp-2 min-h-[36px] mb-4">
                        {proj.description || 'No description provided.'}
                      </p>

                      {/* Mini Completion Progress Track */}
                      <div className="w-full h-1 bg-white/[0.08] rounded-full overflow-hidden mb-3">
                        <div
                          className="h-full bg-zinc-200 transition-[width] duration-300"
                          style={{ width: `${percentDone}%` }}
                        />
                      </div>
                    </div>

                    <div className="pt-3 border-t border-white/[0.08] flex items-center justify-between text-sm text-zinc-400">
                      <div className="flex items-center gap-4 tabular-nums">
                        <span>{proj.totalIssues} {proj.totalIssues === 1 ? 'issue' : 'issues'}</span>
                        <span aria-hidden="true" className="text-zinc-700">•</span>
                        <span className="text-zinc-300">{percentDone}% done</span>
                      </div>

                      <span className="text-zinc-500 group-hover:text-zinc-200 transition-colors flex items-center gap-1 text-sm">
                        <span>Board</span>
                        <ArrowRight className="w-5 h-5" aria-hidden="true" />
                      </span>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab: Members */}
      {activeTab === 'members' && (
        <div className="pt-2 space-y-6">
          {/* Invite Form */}
          {canManage && (
            <div id="invite" className="bg-[#101012] border border-white/[0.08] rounded-2xl p-7">
              <h3 className="text-base font-semibold text-white mb-3 flex items-center gap-3">
                <UserPlus className="w-5 h-5 text-zinc-400" aria-hidden="true" />
                <span>Invite a member</span>
              </h3>
              <form onSubmit={handleInvite} className="flex flex-col sm:flex-row gap-3.5">
                <input
                  type="email"
                  required
                  autoComplete="email"
                  spellCheck={false}
                  inputMode="email"
                  aria-label="Colleague email address"
                  placeholder="colleague@company.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="flex-1 h-12 bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] rounded-xl px-4 text-sm text-zinc-100 placeholder-zinc-500 transition-colors"
                />

                <select
                  aria-label="Member role"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as WorkspaceRole)}
                  className="h-12 bg-[#09090b] border border-white/[0.08] rounded-xl px-4 text-sm text-zinc-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 focus:border-white/[0.25] font-mono transition-colors"
                >
                  <option value="MEMBER">Role: MEMBER</option>
                  <option value="ADMIN">Role: ADMIN</option>
                </select>

                <button
                  type="submit"
                  disabled={inviting || !inviteEmail.trim()}
                  className="h-12 px-5 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl text-sm font-semibold transition-all flex items-center justify-center gap-3 disabled:bg-zinc-800 disabled:text-zinc-400 disabled:hover:bg-zinc-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                >
                  {inviting && <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />}
                  <span>Add Member</span>
                </button>
              </form>
            </div>
          )}

          {/* Members Table */}
          <div className="border border-white/[0.08] rounded-2xl overflow-x-auto bg-[#101012]">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-zinc-500 text-[13px]">
                  <th className="py-3 px-5 font-semibold">Member</th>
                  <th className="py-3 px-5 font-semibold">Role</th>
                  <th className="py-3 px-5 font-semibold">Joined</th>
                  {canManage && <th className="py-3 px-5 font-semibold text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.08]">
                {members.map((m) => (
                  <tr key={m.id} className="hover:bg-white/[0.03] transition-colors duration-150">
                    <td className="py-3 px-5">
                      <div className="flex items-center gap-4">
                        <div className="w-7 h-7 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center font-medium text-sm text-zinc-200">
                          {m.user.fullName.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="text-sm font-medium text-zinc-200">{m.user.fullName}</div>
                          <div className="text-[13px] text-zinc-500 font-mono">{m.user.email}</div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3 px-5">
                      {isOwner && m.role !== 'OWNER' ? (
                        <select
                          aria-label={`Change role for ${m.user.fullName}`}
                          value={m.role}
                          onChange={(e) => handleRoleChange(m.user.id, e.target.value as WorkspaceRole)}
                          className="h-7 bg-white/[0.06] border border-white/[0.08] rounded-lg px-2 text-sm text-zinc-200 font-mono focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 focus:border-white/[0.25] transition-colors"
                        >
                          <option value="MEMBER">MEMBER</option>
                          <option value="ADMIN">ADMIN</option>
                        </select>
                      ) : (
                        <span className="text-[13px] px-2 py-0.5 rounded-lg bg-white/[0.04] border border-white/[0.08] text-zinc-300 font-medium">
                          {m.role}
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-5 text-zinc-400 text-sm tabular-nums whitespace-nowrap">
                      {new Date(m.joinedAt).toLocaleDateString()}
                    </td>

                    {canManage && (
                      <td className="py-3 px-5 text-right">
                        {m.role !== 'OWNER' && m.user.id !== user?.id && (
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(m.user.id)}
                            aria-label={`Remove ${m.user.fullName} from workspace`}
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-100 hover:bg-white/[0.06] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                            title="Remove member"
                          >
                            <Trash2 className="w-5 h-5" aria-hidden="true" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Transfer Ownership (owner only) */}
          {isOwner && (
            <div className="bg-[#101012] border border-white/[0.08] rounded-2xl p-7">
              <h3 className="text-base font-semibold text-white mb-1.5 flex items-center gap-3">
                <ArrowLeftRight className="w-5 h-5 text-zinc-400" aria-hidden="true" />
                <span>Transfer ownership</span>
              </h3>
              {isDemo ? (
                <p className="text-sm text-zinc-400">
                  Unavailable in the demo sandbox — demo members are sample data. Exit the
                  demo and sign in to transfer a real workspace.
                </p>
              ) : transferTargets.length === 0 ? (
                <p className="text-sm text-zinc-400">
                  Add another member first — ownership can only be transferred to an
                  existing member of this workspace.
                </p>
              ) : (
                <>
                  <p className="text-sm text-zinc-400 mb-3">
                    Hand this workspace to another member. You will no longer be the owner
                    and will lose owner-only actions such as deleting the workspace; only
                    the new owner can transfer it back.
                  </p>
                  <form onSubmit={handleTransferOwnership} className="flex flex-col sm:flex-row gap-3.5">
                    <select
                      aria-label="New owner"
                      required
                      value={transferTargetId}
                      onChange={(e) => setTransferTargetId(e.target.value)}
                      disabled={transferring}
                      className="flex-1 h-12 bg-[#09090b] border border-white/[0.08] rounded-xl px-4 text-sm text-zinc-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 focus:border-white/[0.25] transition-colors disabled:bg-zinc-800 disabled:text-zinc-400 disabled:hover:bg-zinc-800"
                    >
                      <option value="">Choose a member…</option>
                      {transferTargets.map((m) => (
                        <option key={m.id} value={m.user.id}>
                          {m.user.fullName} ({m.user.email}) — {m.role}
                        </option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      disabled={transferring || !transferTargetId}
                      className="h-12 px-5 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl text-sm font-semibold transition-all flex items-center justify-center gap-3 disabled:bg-zinc-800 disabled:text-zinc-400 disabled:hover:bg-zinc-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                    >
                      {transferring && <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />}
                      <span>{transferring ? 'Transferring…' : 'Transfer Ownership'}</span>
                    </button>
                  </form>
                </>
              )}
            </div>
          )}

          {/* Danger Zone */}
          {isOwner && (
            <div className="pt-6 border-t border-white/[0.08]">
              <div className="border border-white/[0.08] bg-[#101012] rounded-2xl p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                <div>
                  <h4 className="flex items-center gap-3 text-base font-semibold text-zinc-100"><span className="h-1.5 w-1.5 rounded-full bg-rose-400" aria-hidden="true" />Danger zone</h4>
                  <p className="text-sm text-zinc-400 mt-1">
                    Permanently delete this workspace and all associated projects, issues, and comments.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDeleteWorkspace}
                  className="h-12 px-5 bg-transparent hover:bg-white/[0.04] text-rose-300 border border-rose-900/60 rounded-xl text-base font-medium transition-colors self-start sm:self-auto cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                >
                  Delete Workspace
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create Project Modal */}
      <CreateProjectModal
        workspaceId={workspaceId}
        isOpen={createProjectOpen}
        onClose={() => setCreateProjectOpen(false)}
        onCreated={(newProj) => setProjects((prev) => [newProj, ...prev])}
      />
    </div>
  );
}
