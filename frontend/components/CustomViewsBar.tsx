'use client';

import React, { useState, useEffect } from 'react';
import {
  Layers,
  User,
  Flame,
  GitPullRequest,
  Inbox,
  BookmarkPlus,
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

  return (
    <div className="flex items-center gap-3 overflow-x-auto pb-1 text-sm select-none scrollbar-none">
      <span className="text-[13px] text-zinc-500 mr-1 shrink-0">
        Views:
      </span>

      {allPresets.map((preset) => {
        const isActive = activePresetId === preset.id;
        return (
          <button
            key={preset.id}
            type="button"
            onClick={() => {
              if (preset.id === 'my-assigned' && currentUserId) {
                onSelectPreset({ ...preset, assigneeFilter: currentUserId });
              } else {
                onSelectPreset(preset);
              }
            }}
            className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors motion-reduce:transition-none shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
              isActive
                ? 'bg-white/[0.08] text-white border border-white/[0.16] font-medium'
                : 'text-zinc-400 hover:text-zinc-200 bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.08]'
            }`}
          >
            {getIconComponent(preset.icon)}
            <span>{preset.name}</span>
            {preset.isCustom && (
              <span
                onClick={(e) => handleDeleteCustomPreset(preset.id, e)}
                className="hover:text-zinc-300 transition p-0.5 ml-1"
                title="Delete view"
              >
                &times;
              </span>
            )}
          </button>
        );
      })}

      <button
        type="button"
        onClick={() => setShowSaveModal(true)}
        className="flex items-center gap-1 px-3.5 py-2.5 rounded-lg text-[13px] font-medium text-zinc-300 hover:text-white bg-transparent hover:bg-white/[0.06] border border-white/[0.08] transition-colors motion-reduce:transition-none shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        title="Save active filter as custom view"
      >
        <BookmarkPlus className="w-3 h-3" />
        <span>Save View</span>
      </button>

      {/* Save View Modal */}
      {showSaveModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/70">
          <div className="bg-[#101012] border border-white/[0.08] rounded-2xl max-w-sm w-full p-7 space-y-5">
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-3">
              <h3 className="text-base font-semibold text-white">Save Custom View</h3>
              <button
                onClick={() => setShowSaveModal(false)}
                className="text-zinc-400 hover:text-white rounded-lg px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40" aria-label="Close"
              >
                &times;
              </button>
            </div>
            <form onSubmit={handleSaveView} className="space-y-4">
              <div>
                <label className="text-sm text-zinc-400 block mb-1">View Name</label>
                <input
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
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSaveModal(false)}
                  className="px-4 py-2.5 rounded-lg text-sm text-zinc-400 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!customViewName.trim()}
                  className="px-4 py-2.5 rounded-xl bg-white hover:bg-zinc-200 text-zinc-950 text-sm font-semibold cursor-pointer disabled:bg-zinc-800 disabled:text-zinc-400 disabled:hover:bg-zinc-800"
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
