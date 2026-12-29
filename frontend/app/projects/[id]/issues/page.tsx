'use client';

import React, { useEffect, useState, use, useCallback } from 'react';
import Link from 'next/link';
import { Issue, IssuePriority, IssueStatus, IssueType, Label, Project, Workspace, WorkspaceMember } from '@/types';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { liveEvents } from '@/lib/live-events';
import { KanbanBoard } from '@/components/KanbanBoard';
import { IssueTable } from '@/components/IssueTable';
import { CreateIssueModal } from '@/components/CreateIssueModal';
import { CustomViewsBar, ViewPreset } from '@/components/CustomViewsBar';
import { GitHubWebhookModal } from '@/components/GitHubWebhookModal';
import {
  Kanban,
  Table as TableIcon,
  Plus,
  Search,
  X,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  Webhook,
} from 'lucide-react';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { ShortcutsModal } from '@/components/ShortcutsModal';

export default function ProjectIssuesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const resolvedParams = use(params);
  const projectId = resolvedParams.id;

  const { user, isDemo } = useAuth();
  const [project, setProject] = useState<Project | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [labels, setLabels] = useState<Label[]>([]);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [loading, setLoading] = useState(true);

  // View mode
  const [viewMode, setViewMode] = useState<'kanban' | 'table'>('kanban');

  // View Presets
  const [activePresetId, setActivePresetId] = useState('all');

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<IssueStatus | ''>('');
  const [priorityFilter, setPriorityFilter] = useState<IssuePriority | ''>('');
  const [typeFilter, setTypeFilter] = useState<IssueType | ''>('');
  const [assigneeFilter, setAssigneeFilter] = useState<string>('');
  const [labelFilter, setLabelFilter] = useState<string>('');
  const [prioritiesFilter, setPrioritiesFilter] = useState<IssuePriority[]>([]);

  // Pagination for table view
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [totalElements, setTotalElements] = useState(0);

  // Modals
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [webhookModalOpen, setWebhookModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Power-user global shortcuts on issues board
  useKeyboardShortcuts({
    onNewIssue: () => setCreateModalOpen(true),
    onToggleShortcuts: () => setShortcutsModalOpen((prev) => !prev),
    enabled: !createModalOpen,
  });

  const loadInitialData = useCallback(async () => {
    try {
      setLoading(true);
      const proj = await api.projects.get(projectId);
      setProject(proj);

      const [ws, lbls, mems] = await Promise.all([
        api.workspaces.get(proj.workspaceId),
        api.labels.list(projectId),
        api.workspaces.getMembers(proj.workspaceId),
      ]);
      setWorkspace(ws);
      setLabels(lbls);
      setMembers(mems);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load project details');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  const fetchIssues = useCallback(async () => {
    try {
      const multiPriority = prioritiesFilter.length > 0;
      const res = await api.issues.list(projectId, {
        status: statusFilter || undefined,
        priority: priorityFilter || undefined,
        priorities: multiPriority ? prioritiesFilter : undefined,
        issueType: typeFilter || undefined,
        assigneeId: assigneeFilter || undefined,
        labelId: labelFilter || undefined,
        search: search.trim() || undefined,
        // Multi-priority presets load one big page and filter client-side
        // too, so they stay correct even if the backend ignores the param.
        page: viewMode === 'table' && !multiPriority ? page : 0,
        size: viewMode === 'table' && !multiPriority ? 20 : 100,
      });
      const content = multiPriority
        ? (res.content || []).filter((i) => prioritiesFilter.includes(i.priority))
        : res.content;
      setIssues(content);
      setTotalPages(multiPriority ? 1 : res.totalPages);
      setTotalElements(multiPriority ? content.length : res.totalElements);
      setError(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to fetch issues');
    }
  }, [projectId, statusFilter, priorityFilter, prioritiesFilter, typeFilter, assigneeFilter, labelFilter, search, page, viewMode]);

  useEffect(() => {
    loadInitialData();
  }, [loadInitialData]);

  useEffect(() => {
    fetchIssues();
  }, [fetchIssues]);

  // Periodic background revalidation (every 15s when tab is visible and not creating)
  useEffect(() => {
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible' && !createModalOpen) {
        fetchIssues();
      }
    }, 15000);
    return () => clearInterval(interval);
  }, [fetchIssues, createModalOpen]);

  // Cross-tab & Real-time Live Event Sync
  useEffect(() => {
    const unsubscribe = liveEvents.subscribe((event) => {
      if (!event.projectId || event.projectId === projectId) {
        fetchIssues();
      }
    });
    return () => unsubscribe();
  }, [fetchIssues, projectId]);

  const handleSelectPreset = (preset: ViewPreset) => {
    setActivePresetId(preset.id);
    setStatusFilter(preset.statusFilter || '');
    setPriorityFilter(preset.priorityFilter || '');
    setPrioritiesFilter(preset.prioritiesFilter || []);
    setTypeFilter((preset.typeFilter as IssueType) || '');
    setLabelFilter(preset.labelFilter || '');
    setSearch(preset.searchFilter || '');
    setAssigneeFilter(preset.assigneeFilter || '');
    setPage(0);
  };

  // Command palette "Create Issue" lands here with ?create=1.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('create') === '1') {
      setCreateModalOpen(true);
      params.delete('create');
      const qs = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
    }
  }, []);

  const handleStatusChange = async (issueId: string, newStatus: IssueStatus) => {
    try {
      const updated = await api.issues.changeStatus(issueId, newStatus);
      setIssues((prev) => prev.map((i) => (i.id === issueId ? updated : i)));

      // Dispatch real-time synchronization event
      liveEvents.dispatch({
        type: 'issue_updated',
        title: `${updated.issueKey} Status Changed`,
        description: `Moved to ${newStatus.replace('_', ' ')}`,
        issueKey: updated.issueKey,
        issueId: updated.id,
        projectId,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to update issue status');
    }
  };

  const hasActiveFilters = Boolean(
    search || statusFilter || priorityFilter || prioritiesFilter.length > 0 || typeFilter || assigneeFilter || labelFilter || activePresetId !== 'all'
  );

  const clearFilters = () => {
    setActivePresetId('all');
    setSearch('');
    setStatusFilter('');
    setPriorityFilter('');
    setPrioritiesFilter([]);
    setTypeFilter('');
    setAssigneeFilter('');
    setLabelFilter('');
    setPage(0);
  };

  if (loading && !project) {
    return (
      <div className="w-full min-w-0 px-4 sm:px-6 lg:px-8 py-6 space-y-5 bg-[#09090b]">
        <div className="flex justify-between items-center pb-4 border-b border-white/[0.08]">
          <div className="space-y-2">
            <div className="h-4 bg-[#101012] rounded w-32" />
            <div className="h-7 bg-[#101012] rounded w-48" />
          </div>
          <div className="h-9 bg-[#101012] rounded-lg w-28" />
        </div>
        <div className="h-10 bg-[#101012] border border-white/[0.08] rounded-xl w-full" />
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div className="h-80 bg-[#101012] border border-white/[0.08] rounded-xl p-4" />
          <div className="h-80 bg-[#101012] border border-white/[0.08] rounded-xl p-4" />
          <div className="h-80 bg-[#101012] border border-white/[0.08] rounded-xl p-4" />
          <div className="h-80 bg-[#101012] border border-white/[0.08] rounded-xl p-4" />
        </div>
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
            onClick={loadInitialData}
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

  return (
    <div className="w-full min-w-0 px-4 sm:px-6 lg:px-8 py-6 space-y-5 bg-[#09090b]">
      {/* Top Header: Breadcrumbs & Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/[0.08]">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-zinc-500 mb-1">
            {workspace && (
              <>
                <Link href={`/workspaces/${workspace.id}`} className="hover:text-zinc-300 transition-colors">
                  {workspace.name}
                </Link>
                <span>/</span>
              </>
            )}
            <Link href={`/projects/${project.id}`} className="hover:text-zinc-300 transition-colors">
              {project.name}
            </Link>
            <span>/</span>
            <span className="text-zinc-200 font-semibold">Issues</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3 min-w-0">
            <h1 className="text-2xl font-semibold tracking-tight text-white">{project.key} Issues</h1>
            <span className="text-xs px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/[0.08] text-zinc-300 tabular-nums">
              {totalElements} total
            </span>
            <span className="flex items-center gap-1.5 text-[11px] text-zinc-400 px-2 py-0.5 rounded-md border border-white/[0.08]">
              <span className={`w-1.5 h-1.5 rounded-full ${isDemo ? 'bg-zinc-500' : error ? 'bg-rose-400' : 'bg-emerald-400'}`} aria-hidden="true" />
              <span>{isDemo ? 'Demo · local' : error ? 'Connection error' : 'Auto-refresh · 15s'}</span>
            </span>
            <button
              type="button"
              onClick={() => setWebhookModalOpen(true)}
              className="flex items-center gap-1.5 text-xs text-zinc-300 bg-white/[0.03] hover:bg-white/[0.06] px-2.5 py-1 rounded-md border border-white/[0.08] hover:border-white/[0.16] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors cursor-pointer"
              title="GitHub Inbound Webhook Settings"
            >
              <Webhook className="w-3 h-3 text-zinc-400" aria-hidden="true" />
              <span>Webhooks</span>
            </button>
            {project.githubConnected && (
              <Link
                href={`/projects/${project.id}`}
                className="flex items-center gap-1.5 text-xs text-zinc-300 bg-white/[0.03] px-2.5 py-1 rounded-md border border-white/[0.08] hover:border-white/[0.16] transition-colors"
              >
                <GitBranch className="w-3 h-3" aria-hidden="true" />
                <span>GitHub linked</span>
              </Link>
            )}
          </div>
        </div>

        {/* View Toggle & New Issue Button */}
        <div className="flex items-center gap-3">
          <div className="flex items-center bg-white/[0.03] p-1 rounded-lg border border-white/[0.08]" role="group" aria-label="View layout switch">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              aria-pressed={viewMode === 'kanban'}
              aria-label="Board view"
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors motion-reduce:transition-none duration-150 cursor-pointer ${
                viewMode === 'kanban'
                  ? 'bg-white/[0.08] text-white font-medium'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
              }`}
            >
              <Kanban className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Board</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
              aria-label="List view"
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors motion-reduce:transition-none duration-150 cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white/[0.08] text-white font-medium'
                  : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
              }`}
            >
              <TableIcon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>List</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            className="h-9 px-4 bg-white hover:bg-zinc-200 text-zinc-950 rounded-lg text-xs font-semibold transition-colors motion-reduce:transition-none duration-150 flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>New Issue</span>
            <kbd className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-zinc-200 text-zinc-900 border border-zinc-300 font-mono text-[10px] font-semibold">
              C
            </kbd>
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="p-3.5 rounded-lg bg-[#101012] border border-white/[0.08] text-zinc-200 text-xs font-mono">
          {error}
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="bg-[#101012] border border-white/[0.08] rounded-xl p-3 space-y-3">
        {/* Custom Views & Smart Filter Presets */}
        <CustomViewsBar
          currentUserId={user?.id}
          activePresetId={activePresetId}
          onSelectPreset={handleSelectPreset}
          currentFilters={{
            status: statusFilter,
            priority: priorityFilter,
            priorities: prioritiesFilter,
            type: typeFilter,
            label: labelFilter,
            search,
            assignee: assigneeFilter,
          }}
        />

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 pt-2 border-t border-white/[0.04]">
          {/* Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              type="text"
              aria-label="Search issues"
              placeholder="Search by title, description, or key…"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setActivePresetId('');
                setPage(0);
              }}
              className="w-full h-9 bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30 rounded-lg pl-9 pr-3 text-xs text-zinc-100 placeholder-zinc-500 transition-colors"
            />
          </div>

          {/* Quick Filters */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Status Filter */}
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as IssueStatus | '');
                setActivePresetId('');
                setPage(0);
              }}
              className="h-9 bg-[#09090b] border border-white/[0.08] rounded-lg px-2.5 text-xs text-zinc-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30 focus:border-white/[0.25] transition-colors"
            >
              <option value="">Status: All</option>
              <option value="TODO">To Do</option>
              <option value="IN_PROGRESS">In Progress</option>
              <option value="IN_REVIEW">In Review</option>
              <option value="DONE">Done</option>
            </select>

            {/* Priority Filter */}
            <select
              aria-label="Filter by priority"
              value={priorityFilter}
              onChange={(e) => {
                setPriorityFilter(e.target.value as IssuePriority | '');
                setPrioritiesFilter([]);
                setActivePresetId('');
                setPage(0);
              }}
              className="h-9 bg-[#09090b] border border-white/[0.08] rounded-lg px-2.5 text-xs text-zinc-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30 focus:border-white/[0.25] transition-colors"
            >
              <option value="">Priority: All</option>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </select>

            {/* Type Filter */}
            <select
              aria-label="Filter by issue type"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value as IssueType | '');
                setActivePresetId('');
                setPage(0);
              }}
              className="h-9 bg-[#09090b] border border-white/[0.08] rounded-lg px-2.5 text-xs text-zinc-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30 focus:border-white/[0.25] transition-colors"
            >
              <option value="">Type: All</option>
              <option value="TASK">Task</option>
              <option value="BUG">Bug</option>
              <option value="FEATURE">Feature</option>
            </select>

            {/* Assignee Filter */}
            <select
              aria-label="Filter by assignee"
              value={assigneeFilter}
              onChange={(e) => {
                setAssigneeFilter(e.target.value);
                setActivePresetId('');
                setPage(0);
              }}
              className="h-9 bg-[#09090b] border border-white/[0.08] rounded-lg px-2.5 text-xs text-zinc-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30 focus:border-white/[0.25] transition-colors"
            >
              <option value="">Assignee: All</option>
              {members.map((m) => (
                <option key={m.user.id} value={m.user.id}>
                  {m.user.fullName}
                </option>
              ))}
            </select>

            {/* Label Filter */}
            {labels.length > 0 && (
              <select
                aria-label="Filter by label"
                value={labelFilter}
                onChange={(e) => {
                  setLabelFilter(e.target.value);
                  setActivePresetId('');
                  setPage(0);
                }}
                className="h-9 bg-[#09090b] border border-white/[0.08] rounded-lg px-2.5 text-xs text-zinc-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30 focus:border-white/[0.25] transition-colors"
              >
                <option value="">Label: All</option>
                {labels.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            )}

            {/* Clear Filters */}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                aria-label="Reset all filters"
                className="h-9 flex items-center gap-1.5 px-3 text-xs text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.06] rounded-lg border border-white/[0.08] transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {viewMode === 'kanban' && totalElements > issues.length && (
        <div role="status" className="p-3 rounded-lg bg-[#101012] border border-white/[0.08] text-xs text-zinc-300">
          Board shows the first {issues.length} of {totalElements} matching issues.
          Use filters or the List view to see the rest.
        </div>
      )}

      {/* Main View: Kanban or Table */}
      {viewMode === 'kanban' ? (
        <KanbanBoard issues={issues} onStatusChange={handleStatusChange} />
      ) : (
        <div className="space-y-4">
          <IssueTable issues={issues} members={members} onRefresh={fetchIssues} />

          {/* Table Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between py-2 text-xs text-zinc-400 font-mono">
              <div className="tabular-nums">
                Page {page + 1} of {totalPages} ({totalElements} issues)
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Previous page"
                  disabled={page <= 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="p-1.5 rounded-lg bg-[#101012] border border-white/[0.08] hover:border-white/[0.16] disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Next page"
                  disabled={page >= totalPages - 1}
                  onClick={() => setPage((p) => p + 1)}
                  className="p-1.5 rounded-lg bg-[#101012] border border-white/[0.08] hover:border-white/[0.16] disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create Issue Modal */}
      <CreateIssueModal
        projectId={projectId}
        projectKey={project.key}
        labels={labels}
        members={members}
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onCreated={(newIssue) => {
          setIssues((prev) => [newIssue, ...prev]);
          setTotalElements((cnt) => cnt + 1);

          // Dispatch real-time synchronizer notification
          liveEvents.dispatch({
            type: 'issue_created',
            title: `Created ${newIssue.issueKey}`,
            description: newIssue.title,
            issueKey: newIssue.issueKey,
            issueId: newIssue.id,
            projectId,
          });
        }}
      />

      {/* GitHub Inbound Webhook Setup Modal */}
      <GitHubWebhookModal
        isOpen={webhookModalOpen}
        onClose={() => setWebhookModalOpen(false)}
        projectName={project.name}
        projectKey={project.key}
      />

      {/* Keyboard Shortcuts Cheatsheet Modal */}
      <ShortcutsModal
        isOpen={shortcutsModalOpen}
        onClose={() => setShortcutsModalOpen(false)}
      />
    </div>
  );
}
