'use client';

import React, { useState } from 'react';
import { Issue, IssuePriority, IssueType, Label, WorkspaceMember } from '@/types';
import { api } from '@/lib/api';
import { X, Loader2, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { MarkdownEditor } from './MarkdownContent';
import { getWebhookConfig, sendWebhookNotification } from '@/lib/webhook-dispatcher';

interface CreateIssueModalProps {
  projectId: string;
  projectKey: string;
  labels: Label[];
  members: WorkspaceMember[];
  isOpen: boolean;
  onClose: () => void;
  onCreated: (issue: Issue) => void;
}

export function CreateIssueModal({
  projectId,
  projectKey,
  labels,
  members,
  isOpen,
  onClose,
  onCreated,
}: CreateIssueModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [issueType, setIssueType] = useState<IssueType>('TASK');
  const [priority, setPriority] = useState<IssuePriority>('MEDIUM');
  const [assigneeId, setAssigneeId] = useState<string>('');
  const [selectedLabels, setSelectedLabels] = useState<string[]>([]);
  const [dueDate, setDueDate] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [createdLabels, setCreatedLabels] = useState<Label[]>([]);
  const [newLabelName, setNewLabelName] = useState('');
  const [newLabelColor, setNewLabelColor] = useState('#6366F1');
  const [creatingLabel, setCreatingLabel] = useState(false);
  const allLabels = [...labels, ...createdLabels.filter((l) => !labels.some((x) => x.id === l.id))];
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCreateLabel = async () => {
    const name = newLabelName.trim();
    if (!name || creatingLabel) return;
    const existing = allLabels.find((l) => l.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      setSelectedLabels((prev) => (prev.includes(existing.id) ? prev : [...prev, existing.id]));
      setNewLabelName('');
      return;
    }
    setCreatingLabel(true);
    try {
      const created = await api.labels.create(projectId, { name, color: newLabelColor });
      setCreatedLabels((prev) => [...prev, created]);
      setSelectedLabels((prev) => [...prev, created.id]);
      setNewLabelName('');
      toast.success(`Label "${created.name}" created`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create label';
      setError(msg);
      toast.error(msg);
    } finally {
      setCreatingLabel(false);
    }
  };

  const toggleLabel = (labelId: string) => {
    setSelectedLabels((prev) =>
      prev.includes(labelId) ? prev.filter((id) => id !== labelId) : [...prev, labelId]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    setLoading(true);
    setError(null);

    try {
      const newIssue = await api.issues.create(projectId, {
        title: title.trim(),
        description: description.trim() || undefined,
        issueType,
        priority,
        assigneeId: assigneeId || undefined,
        labelIds: selectedLabels.length > 0 ? selectedLabels : undefined,
        dueDate: dueDate ? new Date(dueDate).toISOString() : undefined,
      });

      onCreated(newIssue);
      toast.success(`Created issue ${newIssue.issueKey}`);

      // Outgoing webhook automation
      const webhookConfig = getWebhookConfig(projectId);
      if (webhookConfig.enabled) {
        sendWebhookNotification(webhookConfig, {
          eventType: 'ISSUE_CREATED',
          projectKey,
          projectName: projectKey,
          issueKey: newIssue.issueKey,
          issueTitle: newIssue.title,
          issuePriority: newIssue.priority,
          issueStatus: newIssue.status,
          authorName: 'Engineering Team',
        }).then((res) => {
          if (!res.success && !res.message.startsWith('Skipped')) {
            toast.error(`Webhook not delivered: ${res.message}`);
          }
        }).catch(() => {});
      }

      onClose();
      // Reset form
      setTitle('');
      setDescription('');
      setAssigneeId('');
      setSelectedLabels([]);
      setDueDate('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to create issue';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/80"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-issue-title"
        className="bg-[#101012] border border-white/10 rounded-2xl max-w-xl w-full p-8 relative text-zinc-100 max-h-[90vh] overflow-y-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between pb-3.5 border-b border-white/[0.06] mb-4">
          <div className="flex items-center gap-3.5">
            <span className="font-mono text-sm font-semibold px-2 py-0.5 rounded-lg bg-zinc-900 border border-white/[0.08] text-zinc-300">
              {projectKey}
            </span>
            <h2 id="create-issue-title" className="text-base font-semibold text-white">Create New Issue</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="text-zinc-400 hover:text-white p-1 rounded-xl hover:bg-zinc-900 transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {error && (
          <div role="alert" className="mb-4 p-3 rounded-xl bg-rose-950/60 border border-rose-800/80 text-rose-300 text-sm font-mono">
            {error}
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="issue-title" className="block text-sm font-medium text-zinc-300 mb-1.5">
              Title <span className="text-rose-400">*</span>
            </label>
            <input
              id="issue-title"
              type="text"
              required
              autoFocus
              autoComplete="off"
              spellCheck={false}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Fix login redirect loop"
              className="w-full h-12 bg-[#09090b] border border-white/[0.08] rounded-xl px-4 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-white/40 focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="issue-type" className="block text-sm font-medium text-zinc-300 mb-1.5">Issue Type</label>
              <select
                id="issue-type"
                value={issueType}
                onChange={(e) => setIssueType(e.target.value as IssueType)}
                className="w-full h-12 bg-[#09090b] border border-white/[0.08] rounded-xl px-3.5 text-sm text-zinc-200 focus:outline-none focus:border-white/40 focus-visible:ring-2 focus-visible:ring-white/40 font-mono transition-colors"
              >
                <option value="TASK">Task</option>
                <option value="BUG">Bug</option>
                <option value="FEATURE">Feature</option>
              </select>
            </div>

            <div>
              <label htmlFor="issue-priority" className="block text-sm font-medium text-zinc-300 mb-1.5">Priority</label>
              <select
                id="issue-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value as IssuePriority)}
                className="w-full h-12 bg-[#09090b] border border-white/[0.08] rounded-xl px-3.5 text-sm text-zinc-200 focus:outline-none focus:border-white/40 focus-visible:ring-2 focus-visible:ring-white/40 font-mono transition-colors"
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="issue-assignee" className="block text-sm font-medium text-zinc-300 mb-1.5">Assignee</label>
              <select
                id="issue-assignee"
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className="w-full h-12 bg-[#09090b] border border-white/[0.08] rounded-xl px-3.5 text-sm text-zinc-200 focus:outline-none focus:border-white/40 focus-visible:ring-2 focus-visible:ring-white/40 transition-colors"
              >
                <option value="">Unassigned</option>
                {members.map((m) => (
                  <option key={m.user.id} value={m.user.id}>
                    {m.user.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="issue-due-date" className="block text-sm font-medium text-zinc-300 mb-1.5">Due Date</label>
              <input
                id="issue-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full h-12 bg-[#09090b] border border-white/[0.08] rounded-xl px-3.5 text-sm text-zinc-200 focus:outline-none focus:border-white/40 focus-visible:ring-2 focus-visible:ring-white/40 font-mono transition-colors [color-scheme:dark]"
              />
            </div>
          </div>

          <div>
            <span className="block text-sm font-medium text-zinc-300 mb-2">Labels</span>
            {allLabels.length > 0 ? (
              <div className="flex flex-wrap gap-2 mb-3" role="group" aria-label="Issue labels">
                {allLabels.map((lbl) => {
                  const isSelected = selectedLabels.includes(lbl.id);
                  return (
                    <button
                      type="button"
                      key={lbl.id}
                      onClick={() => toggleLabel(lbl.id)}
                      aria-pressed={isSelected}
                      className={`inline-flex items-center gap-1.5 text-xs font-mono px-2.5 py-1 rounded-lg border transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-white/[0.08] text-white border-white/[0.25] font-semibold'
                          : 'bg-[#09090b] text-zinc-400 border-white/[0.08] hover:border-white/20'
                      }`}
                    >
                      <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: lbl.color || '#71717A' }} aria-hidden="true" />
                      {lbl.name}
                    </button>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-zinc-500 mb-3">No labels yet — create the first one.</p>
            )}
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={newLabelName}
                onChange={(e) => setNewLabelName(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleCreateLabel(); } }}
                placeholder="New label name"
                aria-label="New label name"
                maxLength={50}
                className="w-full min-w-0 h-10 bg-[#09090b] border border-white/[0.08] rounded-xl px-3 text-sm text-zinc-100 placeholder-zinc-600 focus:outline-none focus:border-white/40 focus-visible:ring-2 focus-visible:ring-white/40"
              />
              {['#6366F1', '#22C55E', '#F59E0B', '#EF4444', '#06B6D4', '#A855F7'].map((c) => (
                <button key={c} type="button" onClick={() => setNewLabelColor(c)} aria-label={`Colour ${c}`} aria-pressed={newLabelColor === c} className={`h-5 w-5 shrink-0 rounded-full cursor-pointer ${newLabelColor === c ? 'ring-2 ring-white ring-offset-2 ring-offset-[#101012]' : ''}`} style={{ backgroundColor: c }} />
              ))}
              <button type="button" onClick={handleCreateLabel} disabled={creatingLabel || !newLabelName.trim()} className="shrink-0 inline-flex items-center gap-1 h-10 px-3 rounded-xl bg-white text-zinc-950 text-sm font-semibold disabled:bg-zinc-800 disabled:text-zinc-500 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40">
                {creatingLabel ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <Plus className="w-4 h-4" aria-hidden="true" />}
                Add
              </button>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-zinc-300 mb-1.5">Description</label>
            <MarkdownEditor
              value={description}
              onChange={setDescription}
              placeholder="Provide technical context, reproduction steps, or requirements in markdown…"
              minRows={4}
              enableAiPolish={true}
              issueTitle={title}
              issueType={issueType}
            />
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/[0.06]">
            <button
              type="button"
              onClick={onClose}
              className="px-4.5 py-2.5 rounded-xl text-sm font-medium text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !title.trim()}
              className="px-5 py-2.5 rounded-xl text-sm font-semibold bg-white hover:bg-zinc-200 text-zinc-950 transition-colors flex items-center gap-3 disabled:bg-zinc-800 disabled:text-zinc-400 disabled:hover:bg-zinc-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
            >
              {loading && <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />}
              <span>Create Issue</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
