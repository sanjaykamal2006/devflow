'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Issue, IssuePriority, IssueStatus, WorkspaceMember } from '@/types';
import { StatusBadge } from './StatusBadge';
import { PriorityBadge } from './PriorityBadge';
import { TypeBadge } from './TypeBadge';
import { MessageSquare, GitCommit, CheckSquare, Square, Trash2, UserCheck, X, Loader2, Keyboard } from 'lucide-react';
import { api } from '@/lib/api';
import { toast } from 'sonner';
import { useAuth } from '@/lib/auth-context';
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts';
import { ShortcutsModal } from './ShortcutsModal';

interface IssueTableProps {
  issues: Issue[];
  members?: WorkspaceMember[];
  onRefresh?: () => void;
  /** Show the same table shell as a skeleton instead of an empty state. */
  loading?: boolean;
}

export function IssueTable({ issues, members = [], onRefresh, loading = false }: IssueTableProps) {
  const { user } = useAuth();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchActionLoading, setBatchActionLoading] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  // Status and Priority Dropdown state for bulk actions
  const bulkBarRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (bulkBarRef.current && !bulkBarRef.current.contains(e.target as Node)) {
        setStatusDropdownOpen(false); setPriorityDropdownOpen(false); setAssignDropdownOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setStatusDropdownOpen(false); setPriorityDropdownOpen(false); setAssignDropdownOpen(false); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, []);
  const [statusDropdownOpen, setStatusDropdownOpen] = useState(false);
  const [priorityDropdownOpen, setPriorityDropdownOpen] = useState(false);
  const [assignDropdownOpen, setAssignDropdownOpen] = useState(false);

  const allSelected = issues.length > 0 && selectedIds.size === issues.length;
  const someSelected = selectedIds.size > 0 && !allSelected;

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(issues.map((i) => i.id)));
    }
  };

  const toggleSelectOne = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const clearSelection = () => {
    setSelectedIds(new Set());
    setStatusDropdownOpen(false);
    setPriorityDropdownOpen(false);
    setAssignDropdownOpen(false);
  };

  // Bulk Status Update
  const handleBulkStatus = async (newStatus: IssueStatus) => {
    if (selectedIds.size === 0) return;
    setBatchActionLoading(true);
    setStatusDropdownOpen(false);
    try {
      const ids = Array.from(selectedIds);
      await Promise.all(ids.map((id) => api.issues.changeStatus(id, newStatus)));
      toast.success(`Updated status of ${ids.length} ${ids.length === 1 ? 'issue' : 'issues'} to ${newStatus.replace('_', ' ')}`);
      clearSelection();
      onRefresh?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Bulk status update failed');
    } finally {
      setBatchActionLoading(false);
    }
  };

  // Bulk Priority Update
  const handleBulkPriority = async (newPriority: IssuePriority) => {
    if (selectedIds.size === 0) return;
    setBatchActionLoading(true);
    setPriorityDropdownOpen(false);
    try {
      const ids = Array.from(selectedIds);
      await Promise.all(ids.map((id) => api.issues.update(id, { priority: newPriority })));
      toast.success(`Updated priority of ${ids.length} ${ids.length === 1 ? 'issue' : 'issues'} to ${newPriority}`);
      clearSelection();
      onRefresh?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Bulk priority update failed');
    } finally {
      setBatchActionLoading(false);
    }
  };

  // Bulk Assign
  const handleBulkAssign = async (assigneeId: string | null) => {
    if (selectedIds.size === 0) return;
    setBatchActionLoading(true);
    setAssignDropdownOpen(false);
    try {
      const ids = Array.from(selectedIds);
      await Promise.all(ids.map((id) => api.issues.assign(id, assigneeId || undefined)));
      toast.success(`Reassigned ${ids.length} ${ids.length === 1 ? 'issue' : 'issues'}`);
      clearSelection();
      onRefresh?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Bulk assignment failed');
    } finally {
      setBatchActionLoading(false);
    }
  };

  // Bulk Delete
  const handleBulkDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`Are you sure you want to delete ${selectedIds.size} selected issues? This action cannot be undone.`)) {
      return;
    }
    setBatchActionLoading(true);
    try {
      const ids = Array.from(selectedIds);
      await Promise.all(ids.map((id) => api.issues.delete(id)));
      toast.success(`Deleted ${ids.length} ${ids.length === 1 ? 'issue' : 'issues'}`);
      clearSelection();
      onRefresh?.();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Bulk delete failed');
    } finally {
      setBatchActionLoading(false);
    }
  };

  // Wire Vim power-user keyboard shortcuts
  useKeyboardShortcuts({
    onNextIssue: () => {
      setFocusedIndex((prev) => (prev === null || prev >= issues.length - 1 ? 0 : prev + 1));
    },
    onPrevIssue: () => {
      setFocusedIndex((prev) => (prev === null || prev <= 0 ? issues.length - 1 : prev - 1));
    },
    onToggleSelect: () => {
      if (focusedIndex !== null && issues[focusedIndex]) {
        const id = issues[focusedIndex].id;
        setSelectedIds((prev) => {
          const next = new Set(prev);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        });
      }
    },
    onAssignMe: async () => {
      if (focusedIndex !== null && issues[focusedIndex] && user) {
        const issue = issues[focusedIndex];
        const previousAssigneeId = issue.assignee?.id;
        try {
          await api.issues.assign(issue.id, user.id);
          toast.success(`Assigned ${issue.issueKey} to you`, {
            action: {
              label: 'Undo',
              onClick: () => {
                void api.issues.assign(issue.id, previousAssigneeId)
                  .then(() => { toast.success(`Assignment of ${issue.issueKey} undone`); onRefresh?.(); })
                  .catch(() => toast.error(`Could not undo assignment of ${issue.issueKey}`));
              },
            },
          });
          onRefresh?.();
        } catch (err: unknown) {
          toast.error(err instanceof Error ? err.message : 'Failed to assign issue');
        }
      }
    },
    onSetPriority: async (priority: IssuePriority) => {
      if (focusedIndex !== null && issues[focusedIndex]) {
        const issue = issues[focusedIndex];
        const previousPriority = issue.priority;
        if (previousPriority === priority) return;
        try {
          await api.issues.update(issue.id, { priority });
          toast.success(`Updated ${issue.issueKey} priority to ${priority}`, {
            action: {
              label: 'Undo',
              onClick: () => {
                void api.issues.update(issue.id, { priority: previousPriority })
                  .then(() => { toast.success(`Priority of ${issue.issueKey} restored to ${previousPriority}`); onRefresh?.(); })
                  .catch(() => toast.error(`Could not undo priority change for ${issue.issueKey}`));
              },
            },
          });
          onRefresh?.();
        } catch (err: unknown) {
          toast.error(err instanceof Error ? err.message : 'Failed to update priority');
        }
      }
    },
    onDeleteIssue: async () => {
      if (selectedIds.size > 0) {
        handleBulkDelete();
        return;
      }
      if (focusedIndex !== null && issues[focusedIndex]) {
        const issue = issues[focusedIndex];
        if (confirm(`Delete issue ${issue.issueKey}? This cannot be undone.`)) {
          try {
            await api.issues.delete(issue.id);
            toast.success(`Deleted ${issue.issueKey}`);
            onRefresh?.();
          } catch (err: unknown) {
            toast.error(err instanceof Error ? err.message : 'Failed to delete issue');
          }
        }
      }
    },
    onToggleShortcuts: () => setShortcutsOpen((prev) => !prev),
    // No shortcuts while a dialog or bulk-action menu is open (the hook
    // also blocks typing/dialog focus on its own).
    enabled: !shortcutsOpen && !statusDropdownOpen && !priorityDropdownOpen && !assignDropdownOpen && !batchActionLoading,
  });

  if (loading) {
    return (
      <div className="relative border border-white/[0.08] rounded-2xl overflow-hidden bg-[#101012] max-w-full" aria-busy="true">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-white/[0.08] text-zinc-500 text-[13px]">
                <th className="py-3 px-4 w-10"><span className="sr-only">Select</span></th>
                <th className="py-3 px-4 font-medium">Key</th>
                <th className="py-3 px-5 font-medium">Title</th>
                <th className="py-3 px-5 font-medium">Status</th>
                <th className="py-3 px-5 font-medium">Priority</th>
                <th className="py-3 px-5 font-medium hidden xl:table-cell">Type</th>
                <th className="py-3 px-5 font-medium">Assignee</th>
                <th className="py-3 px-5 font-medium text-right hidden lg:table-cell">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.08]" role="status" aria-label="Loading issues">
              {Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} aria-hidden="true">
                  <td className="py-3 px-4"><div className="ui-skeleton h-5 w-5 mx-auto" /></td>
                  <td className="py-3 px-4"><div className="ui-skeleton h-3.5 w-16" /></td>
                  <td className="py-3 px-5"><div className="ui-skeleton h-3.5" style={{ width: `${78 - i * 9}%` }} /></td>
                  <td className="py-3 px-5"><div className="ui-skeleton h-5 w-20" /></td>
                  <td className="py-3 px-5"><div className="ui-skeleton h-5 w-16" /></td>
                  <td className="py-3 px-5 hidden xl:table-cell"><div className="ui-skeleton h-5 w-14" /></td>
                  <td className="py-3 px-5"><div className="ui-skeleton h-3.5 w-24" /></td>
                  <td className="py-3 px-5 hidden lg:table-cell"><div className="ui-skeleton h-3.5 w-14 ml-auto" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ShortcutsModal isOpen={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      </div>
    );
  }

  if (issues.length === 0) {
    return (
      <>
        <div className="border border-dashed border-white/[0.08] rounded-2xl p-8 sm:p-12 text-center bg-[#101012]">
          <p className="text-zinc-200 text-base font-medium">No issues match the selected filter criteria.</p>
          <p className="text-zinc-500 text-sm mt-1.5">Try clearing active filters, or create a new issue.</p>
        </div>
        <ShortcutsModal isOpen={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      </>
    );
  }

  return (
    <div className="relative border border-white/[0.08] rounded-2xl overflow-hidden bg-[#101012] max-w-full">
      {/* Floating Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div ref={bulkBarRef} className="sticky top-0 z-30 bg-[#101012] border-b border-white/[0.08] px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <span className="px-3.5 py-0.5 rounded-lg bg-white/[0.06] border border-white/[0.08] text-zinc-200 text-[13px] tabular-nums">
              {selectedIds.size} selected
            </span>
            <button
              type="button"
              onClick={clearSelection}
              className="h-10 whitespace-nowrap shrink-0 text-zinc-500 hover:text-zinc-300 text-sm flex items-center gap-1 transition-colors px-2 rounded-xl hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <X className="w-5 h-5" />
              <span>Deselect all</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3 relative min-w-0">
            {batchActionLoading && <Loader2 className="w-5 h-5 animate-spin motion-reduce:animate-none text-zinc-300" />}

            {/* Set Status Button & Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setStatusDropdownOpen(!statusDropdownOpen);
                  setPriorityDropdownOpen(false);
                  setAssignDropdownOpen(false);
                }}
                className="h-10 px-3 sm:px-4 whitespace-nowrap shrink-0 text-sm font-medium rounded-lg bg-white/[0.04] hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 border border-white/[0.08] text-zinc-200 transition-colors motion-reduce:transition-none flex items-center gap-2"
              >
                <span>Status</span>
                <span className="text-zinc-500 text-xs">▾</span>
              </button>
              {statusDropdownOpen && (
                <div className="absolute right-0 sm:left-0 sm:right-auto mt-1 w-36 max-w-[calc(100vw-2rem)] bg-[#101012] border border-white/[0.08] rounded-xl p-1 z-40">
                  {(['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'] as IssueStatus[]).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => handleBulkStatus(st)}
                      className="w-full text-left px-4 py-2.5 text-sm text-zinc-300 hover:bg-white/[0.08] hover:text-white rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                    >
                      {st.replace('_', ' ')}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Set Priority Button & Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setPriorityDropdownOpen(!priorityDropdownOpen);
                  setStatusDropdownOpen(false);
                  setAssignDropdownOpen(false);
                }}
                className="h-10 px-3 sm:px-4 whitespace-nowrap shrink-0 text-sm font-medium rounded-lg bg-white/[0.04] hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 border border-white/[0.08] text-zinc-200 transition-colors motion-reduce:transition-none flex items-center gap-2"
              >
                <span>Priority</span>
                <span className="text-zinc-500 text-xs">▾</span>
              </button>
              {priorityDropdownOpen && (
                <div className="absolute right-0 sm:left-0 sm:right-auto mt-1 w-32 max-w-[calc(100vw-2rem)] bg-[#101012] border border-white/[0.08] rounded-xl p-1 z-40">
                  {(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as IssuePriority[]).map((pr) => (
                    <button
                      key={pr}
                      type="button"
                      onClick={() => handleBulkPriority(pr)}
                      className="w-full text-left px-4 py-2.5 text-sm text-zinc-300 hover:bg-white/[0.08] hover:text-white rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                    >
                      {pr}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Bulk Assign Button & Dropdown */}
            {members.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setAssignDropdownOpen(!assignDropdownOpen);
                    setStatusDropdownOpen(false);
                    setPriorityDropdownOpen(false);
                  }}
                  className="h-10 px-3 sm:px-4 whitespace-nowrap shrink-0 text-sm font-medium rounded-lg bg-white/[0.04] hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 border border-white/[0.08] text-zinc-200 transition-colors motion-reduce:transition-none flex items-center gap-2"
                >
                  <UserCheck className="w-5 h-5 text-zinc-400" />
                  <span>Assign</span>
                  <span className="text-zinc-500 text-xs">▾</span>
                </button>
                {assignDropdownOpen && (
                  <div className="absolute right-0 mt-1 w-44 max-w-[calc(100vw-2rem)] bg-[#101012] border border-white/[0.08] rounded-xl p-1 z-40 max-h-48 overflow-y-auto">
                    <button
                      type="button"
                      onClick={() => handleBulkAssign(null)}
                      className="w-full text-left px-4 py-2.5 text-sm text-zinc-400 hover:bg-white/[0.08] hover:text-white rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                    >
                      Unassigned
                    </button>
                    <div className="border-t border-white/[0.08] my-1" />
                    {members.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleBulkAssign(m.user.id)}
                        className="w-full text-left px-4 py-2.5 text-sm text-zinc-300 hover:bg-white/[0.08] hover:text-white truncate rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                      >
                        {m.user.fullName}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Bulk Delete Button */}
            <button
              type="button"
              onClick={handleBulkDelete}
              className="h-10 px-3 sm:px-4 whitespace-nowrap shrink-0 text-sm font-medium rounded-lg bg-transparent hover:bg-white/[0.06] border border-white/[0.08] text-zinc-300 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors motion-reduce:transition-none flex items-center gap-2 cursor-pointer"
              title="Delete selected issues"
            >
              <Trash2 className="w-5 h-5" />
              <span>Delete</span>
            </button>
          </div>
        </div>
      )}

      {/* Main Table */}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[680px] text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-white/[0.08] bg-[#101012] text-zinc-500 text-[13px] select-none">
              <th className="py-3 px-4 w-10 text-center">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={allSelected ? true : someSelected ? 'mixed' : false}
                  onClick={toggleSelectAll}
                  aria-label={allSelected ? 'Deselect all issues' : 'Select all issues'}
                  title={allSelected ? 'Deselect all issues' : 'Select all issues'}
                  className="inline-flex h-8 w-8 min-h-0 items-center justify-center rounded-md p-1 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                >
                  {allSelected ? (
                    <CheckSquare className="w-5 h-5 text-white" />
                  ) : someSelected ? (
                    <CheckSquare className="w-5 h-5 text-zinc-400" />
                  ) : (
                    <Square className="w-5 h-5 text-zinc-600" />
                  )}
                </button>
              </th>
              <th className="py-3 px-4 font-medium">Key</th>
              <th className="py-3 px-5 font-medium">Title</th>
              <th className="py-3 px-5 font-medium">Status</th>
              <th className="py-3 px-5 font-medium">Priority</th>
              <th className="py-3 px-5 font-medium hidden xl:table-cell">Type</th>
              <th className="py-3 px-5 font-medium">Assignee</th>
              <th className="py-3 px-5 font-medium text-right hidden lg:table-cell">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.08]">
            {issues.map((issue, index) => {
              const isSelected = selectedIds.has(issue.id);
              const isFocused = index === focusedIndex;

              return (
                <tr
                  key={issue.id}
                  onClick={(e) => {
                    setFocusedIndex(index);
                    toggleSelectOne(issue.id, e);
                  }}
                  className={`transition-colors duration-150 cursor-pointer group relative ${
                    isFocused ? 'ring-1 ring-white/40 bg-white/[0.04]' : ''
                  } ${
                    isSelected ? 'bg-white/[0.04]' : 'hover:bg-[#101012]'
                  }`}
                >
                  {/* Select Checkbox */}
                  <td className="py-3 px-4 text-center">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={isSelected}
                      onClick={(e) => toggleSelectOne(issue.id, e)}
                      aria-label={isSelected ? `Deselect issue ${issue.issueKey}` : `Select issue ${issue.issueKey}`}
                      title={isSelected ? `Deselect issue ${issue.issueKey}` : `Select issue ${issue.issueKey}`}
                      className="inline-flex h-8 w-8 min-h-0 items-center justify-center rounded-md p-1 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                    >
                      {isSelected ? (
                        <CheckSquare className="w-5 h-5 text-white" />
                      ) : (
                        <Square className="w-5 h-5 text-zinc-600 group-hover:text-zinc-400" />
                      )}
                    </button>
                  </td>

                  {/* Key */}
                  <td className="py-3 px-4 font-mono font-semibold text-zinc-400 group-hover:text-white whitespace-nowrap">
                    <Link
                      href={`/issues/${issue.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className="hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 rounded"
                    >
                      {issue.issueKey}
                    </Link>
                  </td>

                  {/* Title & Labels */}
                  <td className="py-3 px-5 max-w-[280px]">
                    <div className="flex items-center gap-2 min-w-0">
                      <Link
                        href={`/issues/${issue.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className="text-sm font-medium text-zinc-200 group-hover:text-white truncate min-w-0"
                      >
                        {issue.title}
                      </Link>

                      {/* Metadata counts */}
                      <div className="flex items-center gap-3 flex-shrink-0 text-zinc-500 font-mono text-[13px] tabular-nums">
                        {issue.commentCount > 0 && (
                          <span className="flex items-center gap-1" title={`${issue.commentCount} comments`}>
                            <MessageSquare className="w-3 h-3 text-zinc-400" aria-hidden="true" />
                            <span>{issue.commentCount}</span>
                          </span>
                        )}
                        {issue.githubActivityCount > 0 && (
                          <span className="flex items-center gap-1 text-zinc-300" title={`${issue.githubActivityCount} linked commits/PRs`}>
                            <GitCommit className="w-3 h-3" aria-hidden="true" />
                            <span>{issue.githubActivityCount}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {issue.labels && issue.labels.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                        {issue.labels.map((lbl) => (
                          <span
                            key={lbl.id}
                            title={lbl.name}
                            className="text-xs max-w-full break-words px-1.5 py-0.5 rounded border border-white/[0.08] text-zinc-400 bg-white/[0.03]"
                          >
                            {lbl.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>

                  {/* Status */}
                  <td className="py-3 px-5 whitespace-nowrap">
                    <StatusBadge status={issue.status} />
                  </td>

                  {/* Priority */}
                  <td className="py-3 px-5 whitespace-nowrap">
                    <PriorityBadge priority={issue.priority} showIcon={false} size="sm" />
                  </td>

                  {/* Type */}
                  <td className="py-3 px-5 whitespace-nowrap hidden xl:table-cell">
                    <TypeBadge type={issue.issueType} size="sm" />
                  </td>

                  {/* Assignee */}
                  <td className="py-3 px-5 whitespace-nowrap text-zinc-400">
                    {issue.assignee ? (
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 shrink-0 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-xs font-mono font-medium text-zinc-300 tabular-nums">
                          {issue.assignee.fullName.charAt(0).toUpperCase()}
                        </div>
                        <span className="truncate max-w-[120px] text-sm text-zinc-300">{issue.assignee.fullName}</span>
                      </div>
                    ) : (
                      <span className="text-zinc-600 font-mono text-[13px]">Unassigned</span>
                    )}
                  </td>

                  {/* Created Date */}
                  <td className="py-3 px-5 whitespace-nowrap text-right hidden lg:table-cell font-mono text-[13px] text-zinc-500 tabular-nums">
                    {new Date(issue.createdAt).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Power-User Keyboard Hints Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-3 border-t border-white/[0.08] bg-[#101012] text-[13px] text-zinc-500">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 min-w-0">
          <span className="flex items-center gap-3 text-zinc-300">
            <Keyboard className="w-5 h-5 text-zinc-400" />
            <span className="font-medium text-zinc-200">Keyboard</span>
          </span>
          <span className="text-zinc-600 hidden sm:inline">•</span>
          <span className="hidden sm:inline">
            <kbd className="px-1 py-0.5 rounded bg-[#101012] border border-white/[0.08] text-zinc-300 text-xs">J</kbd> <kbd className="px-1 py-0.5 rounded bg-[#101012] border border-white/[0.08] text-zinc-300 text-xs">K</kbd> navigate
          </span>
          <span className="text-zinc-600 hidden sm:inline">•</span>
          <span className="hidden sm:inline">
            <kbd className="px-1 py-0.5 rounded bg-[#101012] border border-white/[0.08] text-zinc-300 text-xs">X</kbd> select
          </span>
          <span className="text-zinc-600 hidden sm:inline">•</span>
          <span className="hidden sm:inline">
            <kbd className="px-1 py-0.5 rounded bg-[#101012] border border-white/[0.08] text-zinc-300 text-xs">Shift+Space</kbd> assign
          </span>
          <span className="text-zinc-600 hidden md:inline">•</span>
          <span className="hidden md:inline">
            <kbd className="px-1 py-0.5 rounded bg-[#101012] border border-white/[0.08] text-zinc-300 text-xs">Shift+1-4</kbd> priority
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShortcutsOpen(true)}
          className="h-9 px-2 whitespace-nowrap shrink-0 hover:text-zinc-200 transition-colors flex items-center gap-2 cursor-pointer text-zinc-400 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          <span>Press</span>
          <kbd className="px-1.5 py-0.5 rounded bg-[#101012] border border-white/[0.08] text-zinc-300 font-semibold text-xs">?</kbd>
          <span>for shortcuts</span>
        </button>
      </div>

      <ShortcutsModal isOpen={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
