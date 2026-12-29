'use client';

import React, { useEffect, useState, use, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import {
  GitHubActivity,
  Issue,
  IssueComment,
  IssuePriority,
  IssueStatus,
  IssueType,
  Label,
  WorkspaceMember,
} from '@/types';
import { api } from '@/lib/api';
import { PriorityBadge } from '@/components/PriorityBadge';
import { TypeBadge } from '@/components/TypeBadge';
import { MarkdownContent, MarkdownEditor } from '@/components/MarkdownContent';
import { getWebhookConfig, sendWebhookNotification } from '@/lib/webhook-dispatcher';
import { safeExternalUrl } from '@/lib/safe-url';
import {
  MessageSquare,
  GitCommit,
  GitPullRequest,
  Tag,
  Trash2,
  Edit2,
  Check,
  X,
  Loader2,
  Send,
  ArrowLeft,
  ExternalLink,
  Calendar,
  User as UserIcon,
  History,
  CircleDot,
  CheckCircle2,
  Download,
  Plus,
  Undo2,
} from 'lucide-react';
import { toast } from 'sonner';

interface TimelineEvent {
  id: string;
  timestamp: string;
  type: string;
  icon: React.ReactNode;
  badgeClass: string;
  title: string;
  actor: string;
  description: string;
  isMarkdown?: boolean;
  url?: string;
  ref?: string;
}

const LABEL_COLORS = ['#6366F1', '#22C55E', '#F59E0B', '#EF4444', '#06B6D4', '#A855F7', '#EC4899', '#71717A'];
const DELETE_UNDO_MS = 6000;

function toDateInputValue(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function csvCell(value: unknown): string {
  let text = value === null || value === undefined ? '' : String(value);
  // Neutralise spreadsheet formula injection from user-written fields.
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function downloadFile(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function IssueDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  useEffect(() => { window.scrollTo(0, 0); }, []);
  const resolvedParams = use(params);
  const issueId = resolvedParams.id;
  const { user } = useAuth();
  const router = useRouter();

  const [issue, setIssue] = useState<Issue | null>(null);
  const [comments, setComments] = useState<IssueComment[]>([]);
  const [activities, setActivities] = useState<GitHubActivity[]>([]);
  const [availableLabels, setAvailableLabels] = useState<Label[]>([]);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [loading, setLoading] = useState(true);

  // Editing state
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleInput, setTitleInput] = useState('');
  const [editingDesc, setEditingDesc] = useState(false);
  const [descInput, setDescInput] = useState('');

  // Comment state
  const [newComment, setNewComment] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editingCommentText, setEditingCommentText] = useState('');

  // Active tab in main area: comments, github, or timeline
  const [mainTab, setMainTab] = useState<'comments' | 'github' | 'timeline'>('comments');
  const [error, setError] = useState<string | null>(null);

  // Label creation / field busy state
  const [newLabelName, setNewLabelName] = useState('');
  const [newLabelColor, setNewLabelColor] = useState(LABEL_COLORS[0]);
  const [creatingLabel, setCreatingLabel] = useState(false);
  const [labelBusyId, setLabelBusyId] = useState<string | null>(null);
  const [savingDue, setSavingDue] = useState(false);
  const [assignBusy, setAssignBusy] = useState(false);

  // Custom delete dialog + soft-delete undo window. The API delete only
  // fires after DELETE_UNDO_MS; Undo cancels the timer, nothing is sent.
  const [deleteTarget, setDeleteTarget] = useState<
    { kind: 'issue' } | { kind: 'comment'; comment: IssueComment } | null
  >(null);
  const [pendingIssueDelete, setPendingIssueDelete] = useState(false);
  const [pendingCommentIds, setPendingCommentIds] = useState<string[]>([]);
  const issueDeleteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commentDeleteTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Leaving the page abandons a pending soft-delete rather than firing
  // it (and a redirect) after the user has moved on.
  useEffect(() => {
    const commentTimers = commentDeleteTimers.current;
    return () => {
      if (issueDeleteTimer.current) clearTimeout(issueDeleteTimer.current);
      commentTimers.forEach((t) => clearTimeout(t));
    };
  }, []);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const issueData = await api.issues.get(issueId);
      setIssue(issueData);
      setTitleInput(issueData.title);
      setDescInput(issueData.description || '');

      const [commentsData, actsData, labelsData] = await Promise.all([
        api.comments.list(issueId),
        api.github.getActivities(issueId),
        api.labels.list(issueData.projectId),
      ]);
      setComments(commentsData);
      setActivities(actsData);
      setAvailableLabels(labelsData);

      const proj = await api.projects.get(issueData.projectId);
      const membersData = await api.workspaces.getMembers(proj.workspaceId);
      setMembers(membersData);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load issue');
    } finally {
      setLoading(false);
    }
  }, [issueId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    if (!deleteTarget) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDeleteTarget(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleteTarget]);

  const handleUpdateStatus = async (newStatus: IssueStatus) => {
    if (!issue) return;
    try {
      const updated = await api.issues.changeStatus(issue.id, newStatus);
      setIssue((prev) => (prev ? { ...prev, status: updated.status } : null));
      toast.success(`Status updated to ${newStatus.replace('_', ' ')}`);

      // Outgoing webhook automation
      const webhookConfig = getWebhookConfig(issue.projectId);
      if (webhookConfig.enabled) {
        sendWebhookNotification(webhookConfig, {
          eventType: 'STATUS_CHANGED',
          projectKey: issue.projectKey || issue.issueKey.split('-')[0],
          projectName: issue.projectKey || 'DevFlow',
          issueKey: issue.issueKey,
          issueTitle: issue.title,
          issuePriority: issue.priority,
          issueStatus: newStatus,
          authorName: user?.fullName || 'Engineer',
        }).then((res) => {
          if (!res.success && !res.message.startsWith('Skipped')) {
            toast.error(`Webhook not delivered: ${res.message}`);
          }
        }).catch(() => {});
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to change status';
      setError(msg);
      toast.error(msg);
    }
  };

  const handleUpdatePriority = async (newPriority: IssuePriority) => {
    if (!issue) return;
    try {
      const updated = await api.issues.update(issue.id, { priority: newPriority });
      setIssue((prev) => (prev ? { ...prev, priority: updated.priority } : null));
      toast.success(`Priority updated to ${newPriority}`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to change priority';
      setError(msg);
      toast.error(msg);
    }
  };

  const handleUpdateType = async (newType: IssueType) => {
    if (!issue) return;
    try {
      const updated = await api.issues.update(issue.id, { issueType: newType });
      setIssue((prev) => (prev ? { ...prev, issueType: updated.issueType } : null));
      toast.success(`Type changed to ${newType}`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to change type';
      setError(msg);
      toast.error(msg);
    }
  };

  const handleAssign = async (assigneeId: string) => {
    if (!issue || assignBusy) return;
    setAssignBusy(true);
    try {
      const updated = await api.issues.assign(issue.id, assigneeId || undefined);
      setIssue((prev) => (prev ? { ...prev, assignee: updated.assignee } : null));
      toast.success('Assignee updated');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update assignee';
      setError(msg);
      toast.error(msg);
    } finally {
      setAssignBusy(false);
    }
  };

  const handleSaveTitle = async () => {
    if (!issue || !titleInput.trim()) return;
    try {
      const updated = await api.issues.update(issue.id, { title: titleInput.trim() });
      setIssue((prev) => (prev ? { ...prev, title: updated.title } : null));
      setEditingTitle(false);
      toast.success('Title updated');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update title';
      setError(msg);
      toast.error(msg);
    }
  };

  const handleSaveDesc = async () => {
    if (!issue) return;
    try {
      const updated = await api.issues.update(issue.id, { description: descInput.trim() });
      setIssue((prev) => (prev ? { ...prev, description: updated.description } : null));
      setEditingDesc(false);
      toast.success('Description updated');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update description';
      setError(msg);
      toast.error(msg);
    }
  };

  const handleToggleLabel = async (labelId: string) => {
    if (!issue || labelBusyId) return;
    const exists = issue.labels?.some((l) => l.id === labelId);
    setLabelBusyId(labelId);
    try {
      const updated = exists
        ? await api.issues.removeLabel(issue.id, labelId)
        : await api.issues.attachLabel(issue.id, labelId);
      setIssue((prev) => (prev ? { ...prev, labels: updated.labels } : null));
      toast.success(exists ? 'Label removed' : 'Label added');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to toggle label';
      setError(msg);
      toast.error(msg);
    } finally {
      setLabelBusyId(null);
    }
  };

  const handleCreateLabel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!issue || creatingLabel) return;
    const name = newLabelName.trim();
    if (!name) return;
    // Reuse an existing label with the same name instead of duplicating it.
    const existing = availableLabels.find((l) => l.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      setNewLabelName('');
      if (!issue.labels?.some((l) => l.id === existing.id)) await handleToggleLabel(existing.id);
      else toast.info(`Label "${existing.name}" is already on this issue`);
      return;
    }
    setCreatingLabel(true);
    try {
      const created = await api.labels.create(issue.projectId, { name, color: newLabelColor });
      setAvailableLabels((prev) => [...prev, created]);
      const updated = await api.issues.attachLabel(issue.id, created.id);
      setIssue((prev) => (prev ? { ...prev, labels: updated.labels } : null));
      setNewLabelName('');
      toast.success(`Label "${created.name}" created and added`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create label';
      setError(msg);
      toast.error(msg);
    } finally {
      setCreatingLabel(false);
    }
  };

  const handleDueDate = async (value: string) => {
    if (!issue || savingDue) return;
    setSavingDue(true);
    try {
      const updated = value
        ? await api.issues.update(issue.id, { dueDate: new Date(`${value}T12:00:00`).toISOString() })
        : await api.issues.update(issue.id, { dueDate: null, clearDueDate: true });
      if (!value && updated.dueDate) {
        // Server kept the date (no clear support): say so, don't fake it.
        toast.error('The server did not clear the due date. It is still set.');
        setIssue((prev) => (prev ? { ...prev, dueDate: updated.dueDate } : null));
        return;
      }
      setIssue((prev) => (prev ? { ...prev, dueDate: updated.dueDate ?? null } : null));
      toast.success(value ? 'Due date updated' : 'Due date cleared');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update due date';
      setError(msg);
      toast.error(msg);
    } finally {
      setSavingDue(false);
    }
  };

  const handleExport = (format: 'json' | 'csv') => {
    if (!issue) return;
    const visibleComments = comments.filter((c) => !pendingCommentIds.includes(c.id));
    if (format === 'json') {
      downloadFile(
        `${issue.issueKey}.json`,
        JSON.stringify(
          { exportedAt: new Date().toISOString(), issue, comments: visibleComments, githubActivity: activities },
          null,
          2
        ),
        'application/json'
      );
    } else {
      const rows: unknown[][] = [
        ['field', 'value'],
        ['issueKey', issue.issueKey],
        ['title', issue.title],
        ['description', issue.description || ''],
        ['status', issue.status],
        ['priority', issue.priority],
        ['type', issue.issueType],
        ['project', issue.projectName || issue.projectKey || ''],
        ['reporter', issue.reporter.fullName],
        ['reporterEmail', issue.reporter.email || ''],
        ['assignee', issue.assignee?.fullName || ''],
        ['labels', (issue.labels || []).map((l) => l.name).join('; ')],
        ['dueDate', issue.dueDate || ''],
        ['createdAt', issue.createdAt],
        ['updatedAt', issue.updatedAt],
        [],
        ['commentAuthor', 'commentCreatedAt', 'comment'],
        ...visibleComments.map((c) => [c.author.fullName, c.createdAt, c.content]),
      ];
      downloadFile(
        `${issue.issueKey}.csv`,
        rows.map((r) => r.map(csvCell).join(',')).join('\r\n'),
        'text/csv;charset=utf-8'
      );
    }
    toast.success(`Exported ${issue.issueKey} as ${format.toUpperCase()}`);
  };

  const cancelPendingIssueDelete = useCallback(() => {
    if (issueDeleteTimer.current) clearTimeout(issueDeleteTimer.current);
    issueDeleteTimer.current = null;
    setPendingIssueDelete(false);
    toast.dismiss('pending-issue-delete');
  }, []);

  const confirmDeleteIssue = () => {
    if (!issue) return;
    setDeleteTarget(null);
    const target = issue;
    setPendingIssueDelete(true);
    toast(`Deleting ${target.issueKey} in ${DELETE_UNDO_MS / 1000}s`, {
      id: 'pending-issue-delete',
      duration: DELETE_UNDO_MS,
      action: {
        label: 'Undo',
        onClick: () => {
          cancelPendingIssueDelete();
          toast.success('Delete cancelled');
        },
      },
    });
    issueDeleteTimer.current = setTimeout(async () => {
      issueDeleteTimer.current = null;
      setPendingIssueDelete(false);
      try {
        await api.issues.delete(target.id);
        toast.success(`Deleted issue ${target.issueKey}`);
        router.push(`/projects/${target.projectId}/issues`);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to delete issue';
        setError(msg);
        toast.error(msg);
      }
    }, DELETE_UNDO_MS);
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newComment.trim() || !issue) return;

    setPostingComment(true);
    try {
      const added = await api.comments.create(issue.id, { content: newComment.trim() });
      setComments((prev) => [...prev, added]);

      // Outgoing webhook automation
      const webhookConfig = getWebhookConfig(issue.projectId);
      if (webhookConfig.enabled) {
        sendWebhookNotification(webhookConfig, {
          eventType: 'COMMENT_ADDED',
          projectKey: issue.projectKey || issue.issueKey.split('-')[0],
          projectName: issue.projectKey || 'DevFlow',
          issueKey: issue.issueKey,
          issueTitle: issue.title,
          authorName: user?.fullName || 'Engineer',
          commentBody: newComment.trim(),
        }).then((res) => {
          if (!res.success && !res.message.startsWith('Skipped')) {
            toast.error(`Webhook not delivered: ${res.message}`);
          }
        }).catch(() => {});
      }

      setNewComment('');
      toast.success('Comment posted');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to post comment';
      setError(msg);
      toast.error(msg);
    } finally {
      setPostingComment(false);
    }
  };

  const handleUpdateComment = async (commentId: string) => {
    if (!editingCommentText.trim()) return;
    try {
      const updated = await api.comments.update(commentId, { content: editingCommentText.trim() });
      setComments((prev) => prev.map((c) => (c.id === commentId ? updated : c)));
      setEditingCommentId(null);
      setEditingCommentText('');
      toast.success('Comment updated');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to edit comment';
      setError(msg);
      toast.error(msg);
    }
  };

  const cancelPendingCommentDelete = useCallback((commentId: string) => {
    const timer = commentDeleteTimers.current.get(commentId);
    if (timer) clearTimeout(timer);
    commentDeleteTimers.current.delete(commentId);
    setPendingCommentIds((prev) => prev.filter((id) => id !== commentId));
    toast.dismiss(`pending-comment-delete-${commentId}`);
  }, []);

  const confirmDeleteComment = (comment: IssueComment) => {
    setDeleteTarget(null);
    setPendingCommentIds((prev) => [...prev, comment.id]);
    toast(`Deleting comment in ${DELETE_UNDO_MS / 1000}s`, {
      id: `pending-comment-delete-${comment.id}`,
      duration: DELETE_UNDO_MS,
      action: {
        label: 'Undo',
        onClick: () => {
          cancelPendingCommentDelete(comment.id);
          toast.success('Delete cancelled');
        },
      },
    });
    const timer = setTimeout(async () => {
      commentDeleteTimers.current.delete(comment.id);
      try {
        await api.comments.delete(comment.id);
        setComments((prev) => prev.filter((c) => c.id !== comment.id));
        toast.success('Comment deleted');
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Failed to delete comment';
        setError(msg);
        toast.error(msg);
      } finally {
        setPendingCommentIds((prev) => prev.filter((id) => id !== comment.id));
      }
    }, DELETE_UNDO_MS);
    commentDeleteTimers.current.set(comment.id, timer);
  };

  // Generate chronological audit timeline from issue events, comments, and git links
  const timelineEvents: TimelineEvent[] = issue
    ? [
        {
          id: 'evt-created',
          timestamp: issue.createdAt,
          type: 'create',
          icon: <CircleDot className="w-3 h-3 text-zinc-400" />,
          badgeClass: 'bg-[#101012] border-white/[0.08]',
          title: 'Issue opened',
          actor: issue.reporter.fullName,
          description: `Created issue ${issue.issueKey} (${issue.issueType}) with priority ${issue.priority}.`,
        },
        ...activities.map((act) => ({
          id: `evt-gh-${act.id}`,
          timestamp: act.eventTimestamp,
          type: 'github',
          icon:
            act.activityType === 'COMMIT' ? (
              <GitCommit className="w-3 h-3 text-zinc-400" />
            ) : (
              <GitPullRequest className="w-3 h-3 text-zinc-400" />
            ),
          badgeClass: 'bg-[#101012] border-white/[0.08]',
          title: act.activityType === 'COMMIT' ? 'Git commit referenced' : 'Pull request referenced',
          actor: act.authorName || 'GitHub',
          description: act.title,
          url: act.url,
          ref: act.externalId.substring(0, 7),
        })),
        ...comments.map((comm) => ({
          id: `evt-comment-${comm.id}`,
          timestamp: comm.createdAt,
          type: 'comment',
          icon: <MessageSquare className="w-3 h-3 text-zinc-400" />,
          badgeClass: 'bg-[#101012] border-white/[0.08]',
          title: 'Comment added',
          actor: comm.author.fullName,
          description: comm.content,
          isMarkdown: true,
        })),
        ...(issue.updatedAt &&
        new Date(issue.updatedAt).getTime() > new Date(issue.createdAt).getTime() + 1000
          ? [
              {
                id: 'evt-updated',
                timestamp: issue.updatedAt,
                type: 'update',
                icon: <CheckCircle2 className="w-3 h-3 text-zinc-400" />,
                badgeClass: 'bg-[#101012] border-white/[0.08]',
                title: 'Issue last updated',
                actor: 'DevFlow',
                description: `Something on this issue changed. Current status: ${issue.status.replace('_', ' ')} • Current priority: ${issue.priority} • Type: ${issue.issueType}${
                  issue.dueDate ? ` • Due: ${new Date(issue.dueDate).toLocaleDateString()}` : ''
                }`,
              },
            ]
          : []),
      ].sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime())
    : [];

  if (loading && !issue) {
    return (
      <div className="w-full max-w-[1500px] mx-auto px-6 sm:px-10 lg:px-12 py-12 space-y-6">
        <div className="flex justify-between items-center pb-4 border-b border-white/[0.08]">
          <div className="h-5 bg-white/[0.06] rounded w-40" />
          <div className="h-12 bg-white/[0.06] rounded-xl w-24" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            <div className="h-12 bg-white/[0.04] rounded-2xl w-3/4" />
            <div className="h-32 bg-[#101012] border border-white/[0.08] rounded-2xl p-6" />
            <div className="h-48 bg-[#101012] border border-white/[0.08] rounded-2xl p-6" />
          </div>
          <div className="space-y-5">
            <div className="h-72 bg-[#101012] border border-white/[0.08] rounded-2xl p-7" />
          </div>
        </div>
      </div>
    );
  }

  if (!issue) {
    return (
      <div className="max-w-4xl mx-auto px-5 py-12 text-center">
        <p className="text-base text-zinc-400">{error || 'Issue not found.'}</p>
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
      {/* Top Header: Breadcrumbs & Actions */}
      <div className="flex items-center justify-between pb-4 border-b border-white/[0.08]">
        <div className="flex items-center gap-3 text-base text-zinc-500 min-w-0">
          <Link href="/dashboard" className="hover:text-zinc-200 transition-colors">Dashboard</Link>
          <span>/</span>
          <Link
            href={`/projects/${issue.projectId}/issues`}
            className="hover:text-zinc-200 flex items-center gap-3 transition-colors"
          >
            <ArrowLeft className="w-5 h-5" aria-hidden="true" />
            <span>{issue.projectName || 'Issues'}</span>
          </Link>
          <span>/</span>
          <span className="font-mono text-sm font-medium text-zinc-200 bg-white/[0.04] px-2 py-0.5 rounded-lg border border-white/[0.08]">
            {issue.issueKey}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button type="button" onClick={() => handleExport('json')} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm text-zinc-300 border border-white/[0.08] hover:bg-white/[0.06] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40">
            <Download className="w-4 h-4" aria-hidden="true" /> JSON
          </button>
          <button type="button" onClick={() => handleExport('csv')} className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm text-zinc-300 border border-white/[0.08] hover:bg-white/[0.06] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40">
            <Download className="w-4 h-4" aria-hidden="true" /> CSV
          </button>
        <button
          type="button"
          onClick={() => setDeleteTarget({ kind: 'issue' })}
          aria-label="Delete issue"
          className="text-zinc-500 hover:text-zinc-100 p-2 rounded-xl hover:bg-white/[0.06] border border-transparent hover:border-white/[0.08] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
          title="Delete issue"
        >
          <Trash2 className="w-5 h-5" aria-hidden="true" />
        </button>
        </div>
      </div>

      {pendingIssueDelete && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-[#101012] border border-rose-400/30 text-zinc-200 text-sm">
          <span>{issue.issueKey} will be deleted in a few seconds. Nothing has been sent yet.</span>
          <button type="button" onClick={() => { cancelPendingIssueDelete(); toast.success('Delete cancelled'); }} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-zinc-950 text-sm font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40">
            <Undo2 className="w-4 h-4" aria-hidden="true" /> Undo delete
          </button>
        </div>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-3.5 p-3.5 rounded-xl bg-[#101012] border border-white/[0.08] text-zinc-300 text-base">
          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Content Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Left Column (2 cols): Title, Description, Tabs */}
        <div className="lg:col-span-2 space-y-6">
          {/* Title Area */}
          <div className="bg-[#101012] border border-white/[0.08] rounded-2xl p-7">
            {editingTitle ? (
              <div className="flex items-center gap-3">
                <input
                  type="text"
                  autoFocus
                  aria-label="Edit issue title"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  className="w-full bg-[#09090b] border border-white/[0.12] focus:border-white/[0.25] rounded-xl px-4 py-2.5 text-lg font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
                />
                <button
                  type="button"
                  onClick={handleSaveTitle}
                  aria-label="Save title"
                  className="p-2 rounded-xl bg-white text-zinc-950 hover:bg-zinc-200 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                >
                  <Check className="w-5 h-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTitleInput(issue.title);
                    setEditingTitle(false);
                  }}
                  aria-label="Cancel title editing"
                  className="p-2 rounded-xl bg-white/[0.06] text-zinc-400 hover:text-white border border-white/[0.08] transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              <div className="flex items-start justify-between gap-5 group">
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white leading-snug">
                  {issue.title}
                </h1>
                <button
                  type="button"
                  onClick={() => setEditingTitle(true)}
                  aria-label="Edit title"
                  className="sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 p-1.5 text-zinc-400 hover:text-white rounded-xl hover:bg-white/[0.06] border border-transparent hover:border-white/[0.08] transition-all cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                  title="Edit title"
                >
                  <Edit2 className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            )}
            <p className="mt-3 text-sm text-zinc-500">
              Opened by <span className="text-zinc-200 font-medium">{issue.reporter.fullName}</span>
              {issue.reporter.email ? <span className="text-zinc-500"> ({issue.reporter.email})</span> : null}
              {' '}on {new Date(issue.createdAt).toLocaleDateString()}
              {issue.assignee ? <> · Assigned to <span className="text-zinc-200 font-medium">{issue.assignee.fullName}</span></> : ' · Unassigned'}
            </p>
          </div>

          {/* Description */}
          <div className="bg-[#101012] border border-white/[0.08] rounded-2xl p-7">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/[0.08] text-base font-medium text-zinc-300">
              <span>Description</span>
              {!editingDesc && (
                <button
                  type="button"
                  onClick={() => setEditingDesc(true)}
                  aria-label="Edit description"
                  className="text-zinc-400 hover:text-zinc-200 text-sm font-sans normal-case flex items-center gap-3 px-2 py-2 rounded-lg hover:bg-white/[0.06] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                >
                  <Edit2 className="w-3 h-3" aria-hidden="true" />
                  <span>Edit</span>
                </button>
              )}
            </div>

            {editingDesc ? (
              <div className="space-y-4">
                <MarkdownEditor
                  value={descInput}
                  onChange={setDescInput}
                  minRows={6}
                  placeholder="Issue description in Markdown…"
                  enableAiPolish={true}
                  issueTitle={issue.title}
                  issueType={issue.issueType}
                />
                <div className="flex items-center justify-end gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setDescInput(issue.description || '');
                      setEditingDesc(false);
                    }}
                    className="px-4 py-2.5 text-sm text-zinc-400 hover:text-zinc-200 rounded-xl hover:bg-white/[0.06] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleSaveDesc}
                    className="px-5 py-2.5 bg-white hover:bg-zinc-200 text-zinc-950 rounded-xl text-sm font-semibold transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                  >
                    Save Description
                  </button>
                </div>
              </div>
            ) : (
              <div className="min-h-[48px] py-2">
                <MarkdownContent content={issue.description || ''} />
              </div>
            )}
          </div>

          {/* Tabs: Comments vs GitHub Activity */}
          <div className="bg-[#101012] border border-white/[0.08] rounded-2xl p-7 space-y-5">
            <div className="flex items-center gap-5 overflow-x-auto border-b border-white/[0.08] text-base font-medium pb-3" role="tablist" aria-label="Issue discussion tabs">
              <button
                type="button"
                role="tab"
                aria-selected={mainTab === 'comments'}
                onClick={() => setMainTab('comments')}
                className={`flex items-center gap-3 pb-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  mainTab === 'comments'
                    ? 'border-white text-white font-semibold'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <MessageSquare className="w-5 h-5" aria-hidden="true" />
                <span>Comments (<span className="tabular-nums">{comments.filter((c) => !pendingCommentIds.includes(c.id)).length}</span>)</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={mainTab === 'github'}
                onClick={() => setMainTab('github')}
                className={`flex items-center gap-3 pb-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  mainTab === 'github'
                    ? 'border-white text-white font-semibold'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <GitCommit className="w-5 h-5" aria-hidden="true" />
                <span>GitHub Activity (<span className="tabular-nums">{activities.length}</span>)</span>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={mainTab === 'timeline'}
                onClick={() => setMainTab('timeline')}
                className={`flex items-center gap-3 pb-1 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                  mainTab === 'timeline'
                    ? 'border-white text-white font-semibold'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <History className="w-5 h-5" aria-hidden="true" />
                <span>Audit Timeline (<span className="tabular-nums">{timelineEvents.length}</span>)</span>
              </button>
            </div>

            {/* Tab: Comments Thread */}
            {mainTab === 'comments' && (
              <div className="space-y-5 pt-1">
                {comments.filter((c) => !pendingCommentIds.includes(c.id)).length === 0 ? (
                  <div className="py-8 text-center text-base text-zinc-500 border border-dashed border-white/[0.08] rounded-xl">
                    No comments yet. Start the conversation below.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {comments.filter((c) => !pendingCommentIds.includes(c.id)).map((comment) => (
                      <div
                        key={comment.id}
                        className="rounded-xl border border-white/[0.08] bg-[#09090b] p-6 space-y-3 group"
                      >
                        <div className="flex items-center justify-between text-sm">
                          <div className="flex items-center gap-3.5">
                            <div className="w-6 h-6 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center text-xs text-zinc-200 font-medium">
                              {comment.author.fullName.charAt(0).toUpperCase()}
                            </div>
                            <span className="font-medium text-zinc-200">{comment.author.fullName}</span>
                            <span className="text-[13px] text-zinc-500 font-mono tabular-nums">
                              {new Date(comment.createdAt).toLocaleString()}
                            </span>
                          </div>

                          {/* Comment actions */}
                          {user?.id === comment.author.id && (
                            <div className="flex items-center gap-1 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingCommentId(comment.id);
                                  setEditingCommentText(comment.content);
                                }}
                                aria-label="Edit comment"
                                className="p-1 text-zinc-500 hover:text-zinc-300 rounded hover:bg-white/[0.06] transition-colors"
                                title="Edit comment"
                              >
                                <Edit2 className="w-3 h-3" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget({ kind: 'comment', comment })}
                                aria-label="Delete comment"
                                className="p-1 text-zinc-500 hover:text-zinc-100 rounded hover:bg-white/[0.06] transition-colors"
                                title="Delete comment"
                              >
                                <Trash2 className="w-3 h-3" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </div>

                        {editingCommentId === comment.id ? (
                          <div className="space-y-3 pt-1">
                            <MarkdownEditor
                              value={editingCommentText}
                              onChange={setEditingCommentText}
                              minRows={3}
                            />
                            <div className="flex items-center justify-end gap-3">
                              <button
                                type="button"
                                onClick={() => setEditingCommentId(null)}
                                className="px-3.5 py-2 text-sm text-zinc-400 hover:text-zinc-200 rounded-xl hover:bg-white/[0.06] transition-colors"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUpdateComment(comment.id)}
                                className="px-4.5 py-2 bg-white text-zinc-950 rounded-xl text-sm font-semibold hover:bg-zinc-200 transition-all"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="text-sm text-zinc-300 pl-8 pt-0.5">
                            <MarkdownContent content={comment.content} />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Add Comment Input */}
                <form onSubmit={handleAddComment} className="space-y-3.5 pt-2">
                  <MarkdownEditor
                    value={newComment}
                    onChange={setNewComment}
                    placeholder="Write a comment or status update using markdown…"
                    minRows={3}
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={postingComment || !newComment.trim()}
                      className="px-5 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 font-semibold text-sm transition-all flex items-center gap-3 disabled:bg-zinc-800 disabled:text-zinc-400 disabled:hover:bg-zinc-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                    >
                      {postingComment ? (
                        <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Send className="w-5 h-5" aria-hidden="true" />
                      )}
                      <span>Post Comment</span>
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Tab: GitHub Linked Activity */}
            {mainTab === 'github' && (
              <div className="space-y-4 pt-1">
                {activities.length === 0 ? (
                  <div className="border border-dashed border-white/[0.08] rounded-xl p-8 text-center text-base text-zinc-400">
                    <GitCommit className="w-6 h-6 text-zinc-600 mx-auto mb-2" />
                    <p>No GitHub activity linked to this issue yet.</p>
                    <p className="text-[13px] text-zinc-500 mt-1">
                      Include <code className="font-mono text-zinc-300">#{issue.issueKey}</code> or{' '}
                      <code className="font-mono text-zinc-300">{issue.issueKey}</code> in your commit message or PR title.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {activities.map((act) => (
                      <div
                        key={act.id}
                        className="rounded-xl border border-white/[0.08] bg-[#09090b] p-3.5 flex items-start justify-between gap-4 text-sm"
                      >
                        <div className="flex items-start gap-4 min-w-0">
                          {act.activityType === 'COMMIT' ? (
                            <GitCommit className="w-5 h-5 text-zinc-400 shrink-0 mt-0.5" />
                          ) : (
                            <GitPullRequest className="w-5 h-5 text-zinc-400 shrink-0 mt-0.5" />
                          )}
                          <div className="min-w-0">
                            {safeExternalUrl(act.url) ? (
                              <a
                                href={safeExternalUrl(act.url) as string}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-medium text-zinc-200 hover:underline hover:text-white flex items-center gap-3 truncate"
                              >
                                <span>{act.title}</span>
                                <ExternalLink className="w-3 h-3 text-zinc-500" />
                              </a>
                            ) : (
                              <span className="font-medium text-zinc-200 truncate">{act.title}</span>
                            )}
                            <div className="flex items-center gap-3 text-xs text-zinc-500 font-mono mt-1">
                              <span>Author: {act.authorName || 'Unknown'}</span>
                              <span>•</span>
                              <span>Ref: {act.externalId.substring(0, 7)}</span>
                            </div>
                          </div>
                        </div>

                        <span className="text-xs font-mono text-zinc-500 shrink-0 tabular-nums">
                          {new Date(act.eventTimestamp).toLocaleDateString()}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tab: Audit Timeline */}
            {mainTab === 'timeline' && (
              <div className="space-y-5 pt-1">
                {timelineEvents.length === 0 ? (
                  <div className="py-8 text-center text-base text-zinc-500 border border-dashed border-white/[0.08] rounded-xl">
                    No timeline events recorded yet.
                  </div>
                ) : (
                  <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-white/[0.08]">
                    {timelineEvents.map((evt) => (
                      <div key={evt.id} className="relative flex items-start gap-4 group">
                        {/* Node point */}
                        <div
                          className={`absolute -left-6 mt-0.5 w-5 h-5 rounded-full flex items-center justify-center border ${evt.badgeClass}`}
                        >
                          {evt.icon}
                        </div>

                        {/* Event content */}
                        <div className="w-full bg-[#09090b] border border-white/[0.08] rounded-xl p-3.5 space-y-1.5.5 transition-colors hover:border-white/[0.12]">
                          <div className="flex items-center justify-between gap-3 text-sm">
                            <div className="flex items-center gap-3">
                              <span className="font-semibold text-white">{evt.title}</span>
                              <span className="text-zinc-500 font-mono text-xs">•</span>
                              <span className="text-zinc-400 font-mono text-[13px]">{evt.actor}</span>
                            </div>
                            <span className="text-xs font-mono text-zinc-500 tabular-nums">
                              {new Date(evt.timestamp).toLocaleString(undefined, {
                                month: 'short',
                                day: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>

                          {evt.isMarkdown ? (
                            <div className="text-sm text-zinc-300 pt-0.5">
                              <MarkdownContent content={evt.description} />
                            </div>
                          ) : evt.url && safeExternalUrl(evt.url) ? (
                            <div className="text-sm text-zinc-300 flex items-center gap-3">
                              <a
                                href={safeExternalUrl(evt.url) as string}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-zinc-100 underline underline-offset-4 hover:text-white flex items-center gap-1 text-sm rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                              >
                                <span>{evt.description}</span>
                                <ExternalLink className="w-3 h-3 text-zinc-500" />
                              </a>
                              {evt.ref && (
                                <span className="font-mono text-xs text-zinc-500 bg-white/[0.06] px-1.5 py-0.5 rounded border border-white/[0.08]">
                                  {evt.ref}
                                </span>
                              )}
                            </div>
                          ) : (
                            <p className="text-sm text-zinc-400 leading-relaxed">{evt.description}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Column (1 col): Metadata Sidebar */}
        <div className="space-y-5">
          <div className="bg-[#101012] border border-white/[0.08] rounded-2xl p-7 space-y-5">
            <h3 className="text-base font-semibold text-zinc-100 pb-3 border-b border-white/[0.08]">
              Issue Properties
            </h3>

            {/* Status Select */}
            <div>
              <label htmlFor="issue-prop-status" className="block text-sm font-medium text-zinc-400 mb-1.5">
                Status
              </label>
              <select
                id="issue-prop-status"
                value={issue.status}
                onChange={(e) => handleUpdateStatus(e.target.value as IssueStatus)}
                className="w-full bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] rounded-xl px-4 py-2.5 text-base text-zinc-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
              >
                <option value="TODO">To Do</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="IN_REVIEW">In Review</option>
                <option value="DONE">Done</option>
              </select>
            </div>

            {/* Priority Select */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="issue-prop-priority" className="block text-sm font-medium text-zinc-400">
                  Priority
                </label>
                <PriorityBadge priority={issue.priority} size="sm" showIcon={false} />
              </div>
              <select
                id="issue-prop-priority"
                value={issue.priority}
                onChange={(e) => handleUpdatePriority(e.target.value as IssuePriority)}
                className="w-full bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] rounded-xl px-4 py-2.5 text-base text-zinc-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </div>

            {/* Type Select */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="issue-prop-type" className="block text-sm font-medium text-zinc-400">
                  Type
                </label>
                <TypeBadge type={issue.issueType} size="sm" />
              </div>
              <select
                id="issue-prop-type"
                value={issue.issueType}
                onChange={(e) => handleUpdateType(e.target.value as IssueType)}
                className="w-full bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] rounded-xl px-4 py-2.5 text-base text-zinc-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
              >
                <option value="TASK">Task</option>
                <option value="BUG">Bug</option>
                <option value="FEATURE">Feature</option>
              </select>
            </div>

            {/* Assignee Select */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="issue-prop-assignee" className="block text-sm font-medium text-zinc-400">
                  Assignee
                </label>
                {user && issue.assignee?.id !== user.id && (
                  <button type="button" disabled={assignBusy} onClick={() => handleAssign(user.id)} className="text-xs text-zinc-400 hover:text-white underline underline-offset-2 disabled:opacity-50 cursor-pointer">
                    Assign to me
                  </button>
                )}
              </div>
              <select
                id="issue-prop-assignee"
                value={issue.assignee?.id || ''}
                disabled={assignBusy}
                onChange={(e) => handleAssign(e.target.value)}
                className="w-full bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] rounded-xl px-4 py-2.5 text-sm text-zinc-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors disabled:opacity-50"
              >
                <option value="">Unassigned</option>
                {issue.assignee && !members.some((m) => m.user.id === issue.assignee!.id) && (
                  <option value={issue.assignee.id}>{issue.assignee.fullName}</option>
                )}
                {members.map((m) => (
                  <option key={m.user.id} value={m.user.id}>
                    {m.user.fullName}{user?.id === m.user.id ? ' (you)' : ''}
                  </option>
                ))}
              </select>
              {members.length === 0 && (
                <p className="mt-1.5 text-xs text-zinc-500">No workspace members loaded — only unassign is available.</p>
              )}
            </div>

            {/* Due date */}
            <div>
              <label htmlFor="issue-prop-due" className="block text-sm font-medium text-zinc-400 mb-1.5">
                Due date
                {issue.dueDate && issue.status !== 'DONE' && new Date(issue.dueDate).getTime() < Date.now() && (
                  <span className="ml-2 text-xs font-medium text-rose-300">Overdue</span>
                )}
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="issue-prop-due"
                  type="date"
                  value={toDateInputValue(issue.dueDate)}
                  disabled={savingDue}
                  onChange={(e) => handleDueDate(e.target.value)}
                  className="w-full bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] rounded-xl px-4 py-2.5 text-sm text-zinc-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 transition-colors disabled:opacity-50 [color-scheme:dark]"
                />
                {issue.dueDate && (
                  <button type="button" disabled={savingDue} onClick={() => handleDueDate('')} className="shrink-0 px-3 py-2.5 rounded-xl text-sm text-zinc-400 border border-white/[0.08] hover:text-white hover:bg-white/[0.06] disabled:opacity-50 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40">
                    Clear
                  </button>
                )}
              </div>
            </div>

            {/* Labels */}
            <div>
              <span className="text-sm font-medium text-zinc-400 mb-2 flex items-center gap-3">
                <Tag className="w-3 h-3 text-zinc-500" aria-hidden="true" />
                <span>Labels</span>
              </span>
              {(issue.labels?.length ?? 0) > 0 ? (
                <div className="flex flex-wrap gap-2 mb-3" aria-label="Labels on this issue">
                  {issue.labels.map((lbl) => (
                    <span key={lbl.id} className="inline-flex items-center gap-1.5 text-xs font-mono pl-2 pr-1 py-0.5 rounded-lg border border-white/[0.16] bg-white/[0.06] text-zinc-100">
                      <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: lbl.color || '#71717A' }} aria-hidden="true" />
                      {lbl.name}
                      <button type="button" disabled={labelBusyId !== null} onClick={() => handleToggleLabel(lbl.id)} aria-label={`Remove label ${lbl.name}`} className="p-0.5 rounded text-zinc-400 hover:text-white disabled:opacity-50 cursor-pointer">
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-zinc-500 mb-3">No labels yet.</p>
              )}
              {availableLabels.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label="Available labels">
                  {availableLabels.map((lbl) => {
                    const isAttached = issue.labels?.some((l) => l.id === lbl.id);
                    return (
                      <button
                        key={lbl.id}
                        type="button"
                        disabled={labelBusyId !== null}
                        onClick={() => handleToggleLabel(lbl.id)}
                        aria-pressed={isAttached}
                        className={`inline-flex items-center gap-1.5 text-xs font-mono px-2 py-0.5 rounded-lg border transition-all cursor-pointer disabled:opacity-50 ${
                          isAttached
                            ? 'bg-white/[0.08] text-white border-white/[0.2]'
                            : 'bg-[#09090b] text-zinc-400 border-white/[0.08] hover:border-white/[0.16]'
                        }`}
                      >
                        <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: lbl.color || '#71717A' }} aria-hidden="true" />
                        {labelBusyId === lbl.id ? '…' : lbl.name}
                      </button>
                    );
                  })}
                </div>
              )}
              <form onSubmit={handleCreateLabel} className="space-y-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={newLabelName}
                    onChange={(e) => setNewLabelName(e.target.value)}
                    placeholder="New label name"
                    aria-label="New label name"
                    maxLength={50}
                    className="w-full min-w-0 bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] rounded-xl px-3 py-2 text-sm text-zinc-200 placeholder-zinc-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                  />
                  <button type="submit" disabled={creatingLabel || !newLabelName.trim()} className="shrink-0 inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-white text-zinc-950 text-sm font-semibold disabled:bg-zinc-800 disabled:text-zinc-500 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40">
                    {creatingLabel ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Plus className="w-4 h-4" aria-hidden="true" />}
                    Add
                  </button>
                </div>
                <div className="flex items-center gap-1.5" role="group" aria-label="Label colour">
                  {LABEL_COLORS.map((c) => (
                    <button key={c} type="button" onClick={() => setNewLabelColor(c)} aria-label={`Colour ${c}`} aria-pressed={newLabelColor === c} className={`h-5 w-5 rounded-full cursor-pointer ${newLabelColor === c ? 'ring-2 ring-white ring-offset-2 ring-offset-[#101012]' : ''}`} style={{ backgroundColor: c }} />
                  ))}
                </div>
              </form>
            </div>

            {/* Metadata Timestamps */}
            <div className="pt-3 border-t border-white/[0.08] text-[13px] text-zinc-500 space-y-3 font-mono">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-3">
                  <UserIcon className="w-3 h-3 text-zinc-500" />
                  <span>Reporter:</span>
                </span>
                <span className="text-zinc-300 font-sans text-right">{issue.reporter.fullName}{issue.reporter.email ? <span className="block text-xs text-zinc-500">{issue.reporter.email}</span> : null}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-3">
                  <Calendar className="w-3 h-3 text-zinc-500" />
                  <span>Created:</span>
                </span>
                <span className="tabular-nums">{new Date(issue.createdAt).toLocaleDateString()}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Updated:</span>
                <span className="tabular-nums">{new Date(issue.updatedAt).toLocaleDateString()}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/80" onClick={(e) => { if (e.target === e.currentTarget) setDeleteTarget(null); }}>
          <div role="alertdialog" aria-modal="true" aria-labelledby="delete-dialog-title" aria-describedby="delete-dialog-desc" className="bg-[#101012] border border-white/10 rounded-2xl max-w-md w-full p-7 text-zinc-100">
            <h2 id="delete-dialog-title" className="text-base font-semibold text-white">
              {deleteTarget.kind === 'issue' ? `Delete ${issue.issueKey}?` : 'Delete this comment?'}
            </h2>
            <p id="delete-dialog-desc" className="mt-2 text-sm text-zinc-400 leading-relaxed">
              {deleteTarget.kind === 'issue'
                ? 'The issue and its comments will be deleted. You will get a few seconds to undo before anything is sent.'
                : 'You will get a few seconds to undo before anything is sent.'}
            </p>
            {deleteTarget.kind === 'comment' && (
              <p className="mt-3 text-sm text-zinc-300 bg-[#09090b] border border-white/[0.08] rounded-xl p-3 line-clamp-3">{deleteTarget.comment.content}</p>
            )}
            <div className="mt-5 flex items-center justify-end gap-3">
              <button type="button" autoFocus onClick={() => setDeleteTarget(null)} className="px-4 py-2.5 rounded-xl text-sm text-zinc-300 border border-white/[0.08] hover:bg-white/[0.06] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => (deleteTarget.kind === 'issue' ? confirmDeleteIssue() : confirmDeleteComment(deleteTarget.comment))}
                className="px-4 py-2.5 rounded-xl text-sm font-semibold bg-rose-600 hover:bg-rose-500 text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
