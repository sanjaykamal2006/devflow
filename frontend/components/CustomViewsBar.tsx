'use client';

import React, { useState, useEffect } from 'react';
import {
  Layers,
  User,
  Flame,
  GitPullRequest,
  Inbox,
  BookmarkPlus,
  Check,
  X,
} from 'lucide-react';
import { IssuePriority, IssueStatus } from '@/types';

export interface ViewPreset {
  id: string;
  name: string;
  icon: string;
  statusFilter?: IssueStatus | '';
  priorityFilter?: IssuePriority | '';
  /** Multi-priority preset (Urgent & High = CRITICAL + HIGH). */
  prioritiesFilter?: IssuePriority[];
  typeFilter?: string;
  labelFilter?: string;
  searchFilter?: string;
  assigneeFilter?: string;
  isCustom?: boolean;
}

interface CustomViewsBarProps {
  currentUserId?: string;
  activePresetId: string;
  onSelectPreset: (preset: ViewPreset) => void;
  currentFilters: {
    status: IssueStatus | '';
    priority: IssuePriority | '';
    priorities?: IssuePriority[];
    type: string;
    label: string;
    search: string;
    assignee: string;
  };
}

const DEFAULT_PRESETS: ViewPreset[] = [
  { id: 'all', name: 'All Issues', icon: 'all' },
  { id: 'my-assigned', name: 'My Assigned', icon: 'user' },
  { id: 'urgent', name: 'Urgent & High', icon: 'flame', prioritiesFilter: ['CRITICAL', 'HIGH'] },
  { id: 'in-review', name: 'In Review', icon: 'pr', statusFilter: 'IN_REVIEW' },
  { id: 'backlog', name: 'To Do Backlog', icon: 'inbox', statusFilter: 'TODO' },
];

const STORAGE_KEY = 'devflow_custom_views';

export function CustomViewsBar({
  currentUserId,
  activePresetId,
  onSelectPreset,
  currentFilters,
}: CustomViewsBarProps) {
  const [customPresets, setCustomPresets] = useState<ViewPreset[]>([]);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [customViewName, setCustomViewName] = useState('');

  useEffect(() => {
    if (!showSaveModal) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setShowSaveModal(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [showSaveModal]);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        setCustomPresets(JSON.parse(stored));
      }
    } catch {}
  }, []);

  const handleSaveView = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customViewName.trim()) return;

    const newPreset: ViewPreset = {
      id: 'custom-' + Date.now(),
      name: customViewName.trim(),
      icon: 'bookmark',
      statusFilter: currentFilters.status,
      priorityFilter: currentFilters.priority,
      prioritiesFilter: currentFilters.priorities,
      typeFilter: currentFilters.type,
      labelFilter: currentFilters.label,
      searchFilter: currentFilters.search,
      assigneeFilter: currentFilters.assignee,
      isCustom: true,
    };

    const updated = [...customPresets, newPreset];
    setCustomPresets(updated);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch {}

    setCustomViewName('');
    setShowSaveModal(false);
    onSelectPreset(newPreset);
  };

  const handleDeleteCustomPreset = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = customPresets.filter((p) => p.id !== id);
    setCustomPresets(updated);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch {}
    if (activePresetId === id) {
      onSelectPreset(DEFAULT_PRESETS[0]);
    }
  };

  const getIconComponent = (icon: string) => {
    switch (icon) {
      case 'user':
        return <User className="w-3 h-3 text-zinc-300" />;
      case 'flame':
        return <Flame className="w-3 h-3 text-zinc-300" />;
      case 'pr':
        return <GitPullRequest className="w-3 h-3 text-zinc-400" />;
      case 'inbox':
        return <Inbox className="w-3 h-3 text-zinc-400" />;
      default:
        return <Layers className="w-3 h-3 text-zinc-400" />;
    }
  };

  const allPresets = [...DEFAULT_PRESETS, ...customPresets];

  // Visible truth about which preset (if any) the current filters match.
  // Manual filter edits clear activePresetId in the parent; if the filters
  // still exactly match a preset, show that preset active, otherwise show
  // a "Custom filters" state instead of pretending nothing is filtered.
  const matchesFilters = (preset: ViewPreset) => {
    const assignee = preset.id === 'my-assigned' ? currentUserId || '' : preset.assigneeFilter || '';
    const presetPriorities = [...(preset.prioritiesFilter || [])].sort().join(',');
    const currentPriorities = [...(currentFilters.priorities || [])].sort().join(',');
    return (
      (preset.statusFilter || '') === currentFilters.status &&
      (preset.priorityFilter || '') === currentFilters.priority &&
      presetPriorities === currentPriorities &&
      (preset.typeFilter || '') === currentFilters.type &&
      (preset.labelFilter || '') === currentFilters.label &&
      (preset.searchFilter || '') === currentFilters.search &&
      assignee === currentFilters.assignee
    );
  };
  const effectiveActiveId =
    allPresets.find(matchesFilters)?.id ??
    (activePresetId === 'my-assigned' && !currentUserId ? activePresetId : '');
  const hasCustomFilters =
    !effectiveActiveId &&
    Boolean(
      currentFilters.status || currentFilters.priority || currentFilters.priorities?.length ||
      currentFilters.type || currentFilters.label || currentFilters.search || currentFilters.assignee,
    );

  return (
    <div className="flex items-center gap-2 overflow-x-auto px-0.5 py-1.5 text-sm select-none scrollbar-none">
      <span className="text-[13px] text-zinc-500 mr-1 shrink-0">
        Views:
      </span>

      {allPresets.map((preset) => {
        const isActive = effectiveActiveId === preset.id;
        const select = () => {
          if (preset.id === 'my-assigned' && currentUserId) {
            onSelectPreset({ ...preset, assigneeFilter: currentUserId });
          } else {
            onSelectPreset(preset);
          }
        };
        const buttonClass = `flex items-center gap-2 h-10 px-3 whitespace-nowrap rounded-lg text-sm transition-colors motion-reduce:transition-none shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
          isActive
            ? 'bg-white/[0.12] text-white border border-white/[0.35] font-semibold'
            : 'text-zinc-400 hover:text-zinc-200 bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.08] font-medium'
        }`;
        const label = (
          <>
            {isActive ? (
              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            ) : (
              getIconComponent(preset.icon)
            )}
            <span>{preset.name}</span>
            {isActive && <span className="sr-only">(active view)</span>}
          </>
        );
        // Custom views get a real, separate delete button — a clickable
        // span nested in the preset button was keyboard-inaccessible.
        return preset.isCustom ? (
          <span key={preset.id} className="flex items-center gap-1 shrink-0">
            <button type="button" onClick={select} aria-pressed={isActive} className={buttonClass}>
              {label}
            </button>
            <button
              type="button"
              onClick={(e) => handleDeleteCustomPreset(preset.id, e)}
              aria-label={`Delete saved view ${preset.name}`}
              title={`Delete saved view ${preset.name}`}
              className="h-10 w-8 shrink-0 flex items-center justify-center rounded-lg text-zinc-500 hover:text-white hover:bg-white/[0.06] border border-white/[0.08] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </span>
        ) : (
          <button key={preset.id} type="button" onClick={select} aria-pressed={isActive} className={buttonClass}>
            {label}
          </button>
        );
      })}

      {hasCustomFilters && (
        <span
          role="status"
          className="flex items-center gap-2 h-10 px-3 whitespace-nowrap rounded-lg text-sm font-semibold bg-white/[0.12] text-white border border-dashed border-white/[0.35] shrink-0"
          title="Filters were changed by hand, so no saved view matches exactly"
        >
          <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Custom filters
        </span>
      )}

      <button
        type="button"
        onClick={() => setShowSaveModal(true)}
        className="flex items-center gap-1.5 h-10 px-3 whitespace-nowrap rounded-lg text-[13px] font-medium text-zinc-300 hover:text-white bg-transparent hover:bg-white/[0.06] border border-white/[0.08] transition-colors motion-reduce:transition-none shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        title="Save active filter as custom view"
      >
        <BookmarkPlus className="w-3 h-3" />
        <span>Save View</span>
      </button>

      {/* Save View Modal */}
      {showSaveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70">
          <div role="dialog" aria-modal="true" aria-labelledby="save-view-title" className="bg-[#101012] border border-white/[0.08] rounded-2xl max-w-sm w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-7 space-y-5">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 id="save-view-title" className="text-base font-semibold text-white">Save Custom View</h3>
              <button
                onClick={() => setShowSaveModal(false)}
                className="h-9 w-9 shrink-0 flex items-center justify-center text-zinc-400 hover:text-white rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40" aria-label="Close save view dialog"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleSaveView} className="space-y-4">
              <div>
                <label htmlFor="custom-view-name" className="text-sm text-zinc-400 block mb-1">View Name</label>
                <input
                  id="custom-view-name"
                  type="text"
                  placeholder="e.g. My Sprint Focus"
                  value={customViewName}
                  onChange={(e) => setCustomViewName(e.target.value)}
                  className="w-full px-4 py-3 rounded-2xl bg-white/[0.05] border border-white/[0.08] text-sm text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30 focus:border-white/[0.25]"
                  autoFocus
                />
              </div>
              <div className="p-2.5 rounded-xl bg-white/[0.03] border border-white/[0.08] text-[13px] font-mono text-zinc-400 space-y-1.5">
                <div>Status: {currentFilters.status || 'Any'}</div>
                <div>
                  Priority:{' '}
                  {currentFilters.priorities?.length
                    ? currentFilters.priorities.join(' + ')
                    : currentFilters.priority || 'Any'}
                </div>
                <div>Type: {currentFilters.type || 'Any'}</div>
                <div>Label: {currentFilters.label ? 'Selected' : 'Any'}</div>
                <div>Search: {currentFilters.search || 'Any'}</div>
                <div>Assignee: {currentFilters.assignee ? 'Selected' : 'Any'}</div>
              </div>
              <div className="flex flex-wrap justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSaveModal(false)}
                  className="h-10 px-4 whitespace-nowrap rounded-lg text-sm text-zinc-400 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!customViewName.trim()}
                  className="h-10 px-4 whitespace-nowrap rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-sm font-semibold cursor-pointer disabled:bg-zinc-800 disabled:text-zinc-400 disabled:hover:bg-zinc-800"
                >
                  Save Preset
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
