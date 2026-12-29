'use client';

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Command } from 'cmdk';
import { useAuth } from '@/lib/auth-context';
import { api } from '@/lib/api';
import { Workspace, Project, Issue } from '@/types';
import { toast } from 'sonner';
import {
  Layers,
  FolderGit2,
  CheckCircle2,
  Plus,
  Settings,
  LayoutDashboard,
  LogOut,
  Search,
  Loader2,
} from 'lucide-react';

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [loading, setLoading] = useState(false);
  const [truncated, setTruncated] = useState(false);
  const [partialFailures, setPartialFailures] = useState(0);
  const loadingRef = useRef(false);
  const router = useRouter();
  const pathname = usePathname();
  const { user, logout } = useAuth();

  // Load every workspace, project, and their issues fresh on each open
  // (no stale-forever cache). Per-project failures are reported, not hidden.
  const loadData = useCallback(async () => {
    if (!user || loadingRef.current) return;
    loadingRef.current = true;
    try {
      setLoading(true);
      const wsList = await api.workspaces.list();
      setWorkspaces(wsList);

      // allSettled: one failing workspace/project must not blank the
      // whole palette. Failures are counted and labelled, not hidden.
      let failures = 0;
      const projectResults = await Promise.allSettled(
        wsList.map((ws) => api.projects.list(ws.id))
      );
      const allProjects = projectResults.flatMap((r) => {
        if (r.status === 'fulfilled') return r.value;
        failures += 1;
        return [];
      });
      setProjects(allProjects);

      const issueResults = await Promise.allSettled(
        allProjects.map((proj) => api.issues.list(proj.id, { size: 100 }))
      );
      let capped = false;
      const allIssues = issueResults.flatMap((r) => {
        if (r.status !== 'fulfilled') {
          failures += 1;
          return [];
        }
        const content = r.value.content || [];
        if ((r.value.totalElements ?? content.length) > content.length) capped = true;
        return content;
      });
      setIssues(allIssues);
      setTruncated(capped);
      setPartialFailures(failures);
      if (failures > 0) {
        toast.error(
          `Some results could not be loaded (${failures} request${failures === 1 ? '' : 's'} failed). Showing what did load.`
        );
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Could not load search results.'
      );
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (open) {
      loadData();
    }
  }, [open, loadData]);

  // Global Keyboard Shortcuts (Cmd+K / Ctrl+K and custom event)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); setSearch(''); return; }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };

    const handleCustomOpen = () => setOpen(true);

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('devflow:open-command-palette', handleCustomOpen);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('devflow:open-command-palette', handleCustomOpen);
    };
  }, [open]);

  const runCommand = (action: () => void) => {
    setOpen(false);
    setSearch('');
    action();
  };

  // Prefer the project the user is currently looking at; only fall
  // back to the first project, and label it so it is never silent.
  const currentProjectId = pathname?.match(/^\/projects\/([^/]+)/)?.[1];
  const createIssueProject =
    projects.find((p) => p.id === currentProjectId) || projects[0];

  const createIssue = () => {
    if (!user) {
      router.push('/login');
      return;
    }
    if (createIssueProject) {
      router.push(`/projects/${createIssueProject.id}/issues?create=1`);
    } else {
      toast.info('Create a workspace and project first, then add issues.');
      router.push('/dashboard');
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-5 bg-black/75 transition-colors"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          setOpen(false);
          setSearch('');
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Command Palette"
        className="w-full max-w-xl bg-[#101012] border border-white/10 rounded-2xl overflow-hidden text-zinc-100 flex flex-col max-h-[75vh]"
      >
        <Command
          filter={(value, search) => {
            if (value.toLowerCase().includes(search.toLowerCase())) return 1;
            return 0;
          }}
          className="flex flex-col flex-1 overflow-hidden"
        >
          {/* Search Header Input */}
          <div className="flex items-center gap-4 px-5 py-3.5 border-b border-white/[0.08] bg-[#09090b]">
            {loading ? (
              <Loader2 className="w-5 h-5 text-zinc-500 animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <Search className="w-5 h-5 text-zinc-400 shrink-0" aria-hidden="true" />
            )}
            <Command.Input
              autoFocus
              value={search}
              onValueChange={setSearch}
              placeholder="Search workspaces, projects, issues, or actions..."
              className="w-full bg-transparent text-base text-zinc-100 placeholder-zinc-500 focus:outline-none"
            />
            <kbd className="hidden sm:inline-flex items-center gap-0.5 px-1.5 py-0.5 text-xs font-mono text-zinc-400 bg-zinc-900 border border-white/[0.08] rounded">
              ESC
            </kbd>
          </div>

          {/* Results List */}
          <Command.List className="overflow-y-auto px-2 py-3.5 max-h-[380px] space-y-1.5 text-sm">
            <Command.Empty className="py-8 text-center text-sm text-zinc-500 font-mono">
              No results found for &quot;{search}&quot;
            </Command.Empty>

            {/* Quick Actions Group */}
            <Command.Group heading="Quick Actions" className="px-2 py-2 text-[13px] font-mono font-medium text-zinc-400 uppercase tracking-wider">
              <Command.Item
                value="Create New Issue c hotkey"
                onSelect={() => runCommand(createIssue)}
                className="flex items-center justify-between px-3.5 py-3 rounded-xl text-zinc-300 hover:text-white hover:bg-white/[0.06] data-[selected=true]:bg-white/[0.08] data-[selected=true]:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
              >
                <div className="flex items-center gap-3.5">
                  <Plus className="w-5 h-5 text-zinc-400" />
                  <span className="font-medium text-zinc-200">
                    Create New Issue{createIssueProject ? ` in ${createIssueProject.key}` : ''}
                  </span>
                </div>
                <kbd className="text-xs font-mono text-zinc-400 bg-zinc-900 px-1.5 py-0.5 rounded border border-white/[0.08]">
                  C
                </kbd>
              </Command.Item>

              <Command.Item
                value="Dashboard workspace overview"
                onSelect={() => runCommand(() => router.push('/dashboard'))}
                className="flex items-center justify-between px-3.5 py-3 rounded-xl text-zinc-300 hover:text-white hover:bg-white/[0.06] data-[selected=true]:bg-white/[0.08] data-[selected=true]:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
              >
                <div className="flex items-center gap-3.5">
                  <LayoutDashboard className="w-5 h-5 text-zinc-400" />
                  <span className="font-medium text-zinc-200">Go to Dashboard</span>
                </div>
                <span className="text-xs font-mono text-zinc-400">Navigation</span>
              </Command.Item>

              <Command.Item
                value="Settings profile account"
                onSelect={() => runCommand(() => router.push('/settings'))}
                className="flex items-center justify-between px-3.5 py-3 rounded-xl text-zinc-300 hover:text-white hover:bg-white/[0.06] data-[selected=true]:bg-white/[0.08] data-[selected=true]:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
              >
                <div className="flex items-center gap-3.5">
                  <Settings className="w-5 h-5 text-zinc-400" />
                  <span className="font-medium text-zinc-200">Settings</span>
                </div>
                <span className="text-xs font-mono text-zinc-400">Settings</span>
              </Command.Item>

              {user && (
                <Command.Item
                  value="Log Out sign out session"
                  onSelect={() => runCommand(logout)}
                  className="flex items-center justify-between px-3.5 py-3 rounded-xl text-zinc-300 hover:text-rose-300 hover:bg-rose-950/20 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                >
                  <div className="flex items-center gap-3.5">
                    <LogOut className="w-5 h-5 text-rose-400" />
                    <span className="font-medium text-rose-300">Sign Out</span>
                  </div>
                  <span className="text-xs font-mono text-zinc-400">Session</span>
                </Command.Item>
              )}
            </Command.Group>

            {/* Workspaces Group */}
            {workspaces.length > 0 && (
              <Command.Group heading="Workspaces" className="px-2 py-2 text-[13px] font-mono font-medium text-zinc-400 uppercase tracking-wider mt-2">
                {workspaces.map((ws) => (
                  <Command.Item
                    key={ws.id}
                    value={`Workspace ${ws.name} ${ws.slug}`}
                    onSelect={() => runCommand(() => router.push(`/workspaces/${ws.id}`))}
                    className="flex items-center justify-between px-3.5 py-3 rounded-xl text-zinc-300 hover:text-white hover:bg-white/[0.06] data-[selected=true]:bg-white/[0.08] data-[selected=true]:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                  >
                    <div className="flex items-center gap-3.5">
                      <Layers className="w-5 h-5 text-zinc-400" />
                      <span className="font-medium text-zinc-200">{ws.name}</span>
                    </div>
                    <span className="text-xs font-mono text-zinc-400">{ws.slug}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {/* Projects Group */}
            {projects.length > 0 && (
              <Command.Group heading="Projects" className="px-2 py-2 text-[13px] font-mono font-medium text-zinc-400 uppercase tracking-wider mt-2">
                {projects.map((proj) => (
                  <Command.Item
                    key={proj.id}
                    value={`Project ${proj.name} ${proj.key}`}
                    onSelect={() => runCommand(() => router.push(`/projects/${proj.id}/issues`))}
                    className="flex items-center justify-between px-3.5 py-3 rounded-xl text-zinc-300 hover:text-white hover:bg-white/[0.06] data-[selected=true]:bg-white/[0.08] data-[selected=true]:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                  >
                    <div className="flex items-center gap-3.5">
                      <FolderGit2 className="w-5 h-5 text-zinc-400" />
                      <span className="font-medium text-zinc-200">{proj.name}</span>
                    </div>
                    <span className="text-xs font-mono text-zinc-400 font-semibold">{proj.key}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            {/* Issues Group */}
            {issues.length > 0 && (
              <Command.Group heading="Issues" className="px-2 py-2 text-[13px] font-mono font-medium text-zinc-400 uppercase tracking-wider mt-2">
                {issues.map((iss) => (
                  <Command.Item
                    key={iss.id}
                    value={`Issue ${iss.issueKey} ${iss.title}`}
                    onSelect={() => runCommand(() => router.push(`/issues/${iss.id}`))}
                    className="flex items-center justify-between px-3.5 py-3 rounded-xl text-zinc-300 hover:text-white hover:bg-white/[0.06] data-[selected=true]:bg-white/[0.08] data-[selected=true]:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                  >
                    <div className="flex items-center gap-3.5 min-w-0 pr-2">
                      <CheckCircle2 className="w-5 h-5 text-zinc-400 shrink-0" />
                      <span className="font-mono text-[13px] font-semibold text-zinc-400 shrink-0">
                        {iss.issueKey}
                      </span>
                      <span className="truncate text-zinc-200">{iss.title}</span>
                    </div>
                    <span className="text-xs font-mono text-zinc-400 uppercase shrink-0">
                      {iss.status.replace('_', ' ')}
                    </span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}
          </Command.List>

          {/* Footer Shortcuts Hint */}
          {(truncated || partialFailures > 0) && (
            <div className="px-5 py-2.5 border-t border-white/[0.08] bg-[#09090b] text-[13px] text-zinc-500">
              {truncated ? 'Showing the first 100 issues per project. ' : ''}
              {partialFailures > 0
                ? `${partialFailures} request${partialFailures === 1 ? '' : 's'} failed — results may be incomplete.`
                : ''}
            </div>
          )}
          <div className="px-5 py-3 border-t border-white/[0.08] bg-[#09090b] flex items-center justify-between text-[13px] text-zinc-400 font-mono">
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1">
                <kbd className="px-1 py-0.5 bg-zinc-900 border border-white/[0.08] rounded text-xs">↑</kbd>
                <kbd className="px-1 py-0.5 bg-zinc-900 border border-white/[0.08] rounded text-xs">↓</kbd>
                <span>navigate</span>
              </span>
              <span className="flex items-center gap-1">
                <kbd className="px-1 py-0.5 bg-zinc-900 border border-white/[0.08] rounded text-xs">↵</kbd>
                <span>select</span>
              </span>
            </div>
            <div className="flex items-center gap-1">
              <kbd className="px-1 py-0.5 bg-zinc-900 border border-white/[0.08] rounded text-xs">ESC</kbd>
              <span>dismiss</span>
            </div>
          </div>
        </Command>
      </div>
    </div>
  );
}
