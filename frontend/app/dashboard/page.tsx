'use client';

import React, { useEffect, useRef, useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Workspace, Project, Issue, WorkspaceMember, IssueStatus } from '@/types';
import { api } from '@/lib/api';
import { NeonGlassLogo } from '@/components/NeonGlassLogo';
import { SkeletonRows } from '@/components/ui-bits';
import { NotificationCenter } from '@/components/NotificationCenter';
import { CreateIssueModal } from '@/components/CreateIssueModal';
import { CreateProjectModal } from '@/components/CreateProjectModal';
import { CreateWorkspaceModal } from '@/components/CreateWorkspaceModal';
import { GitHubWebhookModal } from '@/components/GitHubWebhookModal';
import { PRIORITY_DOT_CLASS, PRIORITY_LABEL } from '@/components/PriorityBadge';
import { subscribeToLiveEvents, dispatchLiveEvent } from '@/lib/live-events';
import {
  Home,
  Layers,
  FolderGit2,
  Users,
  Activity,
  Settings,
  Puzzle,
  Plus,
  Search,
  ChevronDown,
  ChevronRight,
  ArrowRight,
  Check,
  X,
  Menu,
  Zap,
  Inbox,
  ListOrdered,
  LogOut,
  Calendar,
} from 'lucide-react';
import { toast } from 'sonner';

interface ActivityItem {
  id: string;
  user: string;
  avatarColor: string;
  action: string;
  target: string;
  time: string;
  type: 'issue' | 'project' | 'status' | 'ci';
}

export default function DashboardPage() {
  const { user, token, loading: authLoading, logout, enterDemoSandbox, exitDemoSandbox, isDemo } = useAuth();
  const router = useRouter();

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [selectedWorkspace, setSelectedWorkspace] = useState<Workspace | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [members, setMembers] = useState<WorkspaceMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [totalIssueCount, setTotalIssueCount] = useState(0);

  // UI state
  const [activeTab, setActiveTab] = useState<'assigned' | 'created' | 'all'>('assigned');
  // Issues with a status change in flight: their checkbox is disabled so
  // a double-click cannot toggle twice or fight the Undo action.
  const [pendingIssueIds, setPendingIssueIds] = useState<ReadonlySet<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [userDropdownOpen, setUserDropdownOpen] = useState(false);
  const [wsDropdownOpen, setWsDropdownOpen] = useState(false);
  const wsMenuRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (wsMenuRef.current && !wsMenuRef.current.contains(e.target as Node)) setWsDropdownOpen(false);
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) setUserDropdownOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setWsDropdownOpen(false); setUserDropdownOpen(false); } };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey); };
  }, []);

  // Modals
  const [createIssueOpen, setCreateIssueOpen] = useState(false);
  const [createProjectOpen, setCreateProjectOpen] = useState(false);
  const [createWorkspaceOpen, setCreateWorkspaceOpen] = useState(false);
  const [webhookModalOpen, setWebhookModalOpen] = useState(false);
  // Project that New Issue / webhooks / sidebar shortcuts act on.
  // Defaults to the first project only until the user picks one.
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);

  // Activity Feed - Dynamic from live events or empty in production
  const [activities, setActivities] = useState<ActivityItem[]>([]);

  // Redirect to login only when there is truly no session (no token, not
  // demo). A slow backend must not bounce a signed-in user to /login.
  useEffect(() => {
    if (!authLoading && !token && !isDemo) {
      router.replace('/login');
    }
  }, [token, isDemo, authLoading, router]);

  // Load one workspace's projects/members/issues. Failures surface as an
  // honest error state — never as empty data with a "Synced" label.
  const loadForWorkspace = async (activeWs: Workspace | null) => {
    setSelectedWorkspace(activeWs);
    if (!activeWs) {
      setProjects([]);
      setMembers([]);
      setIssues([]);
      setActivities([]);
      setTotalIssueCount(0);
      return;
    }
    const [prjList, memList] = await Promise.all([
      api.projects.list(activeWs.id),
      api.workspaces.getMembers(activeWs.id),
    ]);
    setProjects(prjList);
    setSelectedProjectId((prev) =>
      prev && prjList.some((p) => p.id === prev) ? prev : prjList[0]?.id ?? null
    );
    setMembers(memList);

    const issuePages = await Promise.all(
      prjList.map((p) => api.issues.list(p.id, { size: 100 }))
    );
    const allIssues: Issue[] = issuePages.flatMap((res) => res.content || []);
    setIssues(allIssues);
    setTotalIssueCount(
      issuePages.reduce((sum, res) => sum + (res.totalElements ?? res.content?.length ?? 0), 0)
    );

    // Derive activity from persisted issue timestamps so it survives
    // reloads (live events only ever showed this session's actions).
    setActivities(
      [...allIssues]
        .sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime())
        .slice(0, 10)
        .map((i) => {
          const updated = i.updatedAt && new Date(i.updatedAt).getTime() > new Date(i.createdAt).getTime() + 1000;
          return {
            id: `act-${i.id}-${updated ? 'u' : 'c'}`,
            user: i.reporter?.fullName || 'Teammate',
            avatarColor: '',
            action: updated ? 'updated issue' : 'created issue',
            target: `${i.issueKey} ${i.title}`,
            time: new Date(updated ? i.updatedAt : i.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
            type: updated ? ('status' as const) : ('issue' as const),
          };
        })
    );
  };

  const loadWorkspaceData = async (preferredWorkspaceId?: string) => {
    try {
      setLoading(true);
      setLoadError(null);
      const wsList = await api.workspaces.list();
      setWorkspaces(wsList);
      const activeWs =
        wsList.find((w) => w.id === preferredWorkspaceId) || wsList[0] || null;
      await loadForWorkspace(activeWs);
      setHasLoaded(true);
    } catch (err: unknown) {
      setLoadError(
        err instanceof Error ? err.message : 'Failed to load workspace data.'
      );
      setHasLoaded(false);
    } finally {
      setLoading(false);
    }
  };

  const switchWorkspace = async (ws: Workspace) => {
    setWsDropdownOpen(false);
    if (ws.id === selectedWorkspace?.id) return;
    try {
      setLoading(true);
      setLoadError(null);
      // Clear the previous workspace's data so a failed load cannot
      // present it as the newly selected workspace's.
      setProjects([]);
      setMembers([]);
      setIssues([]);
      setActivities([]);
      await loadForWorkspace(ws);
      setHasLoaded(true);
    } catch (err: unknown) {
      setLoadError(
        err instanceof Error ? err.message : 'Failed to load that workspace.'
      );
      setHasLoaded(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user || token) {
      loadWorkspaceData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, isDemo]);

  // Refresh on return to the tab so mutations elsewhere don't leave stale UI.
  useEffect(() => {
    const onFocus = () => { if (user || token) loadWorkspaceData(selectedWorkspace?.id); };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, isDemo, selectedWorkspace?.id]);

  // Real-time synchronization event listener
  useEffect(() => {
    const unsubscribe = subscribeToLiveEvents((event) => {
      if (event.type === 'issue_created' && event.issue) {
        setIssues((prev) => {
          if (prev.some((i) => i.id === event.issue?.id)) return prev;
          return [event.issue as Issue, ...prev];
        });
        setActivities((prev) => [
          {
            id: `act-${Date.now()}`,
            user: event.issue?.reporter?.fullName || user?.fullName || 'Teammate',
            avatarColor: '',
            action: 'created issue',
            target: `${event.issue?.issueKey || 'NEW'} ${event.issue?.title}`,
            time: 'now',
            type: 'issue',
          },
          ...prev.slice(0, 9),
        ]);
      } else if (event.type === 'issue_updated' && event.issue) {
        setIssues((prev) =>
          prev.map((i) => (i.id === event.issue?.id ? (event.issue as Issue) : i))
        );
        setActivities((prev) => [
          {
            id: `act-${Date.now()}`,
            user: user?.fullName || 'Teammate',
            avatarColor: '',
            action: 'updated issue',
            target: `${event.issue?.issueKey} status to ${event.issue?.status}`,
            time: 'now',
            type: 'status',
          },
          ...prev.slice(0, 9),
        ]);
      }
    });

    return () => unsubscribe();
  }, [user]);

  // Keyboard shortcut: Press 'C' to create issue, '⌘K' for search
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.isComposing || e.defaultPrevented) return;
      const target = e.target as HTMLElement;
      if (
        ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) ||
        target.isContentEditable ||
        target.closest('[role="textbox"], [role="searchbox"], [role="combobox"], [role="menu"], [role="listbox"]') ||
        document.querySelector('[role="dialog"], [aria-modal="true"]')
      ) {
        return;
      }
      if ((e.key === 'c' || e.key === 'C') && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (projects.length === 0) {
          toast.info(
            workspaces.length === 0
              ? 'Create a workspace and project first, then add issues.'
              : 'Create a project first, then add issues.'
          );
        } else {
          setCreateIssueOpen(true);
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('devflow:open-command-palette'));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [projects.length, workspaces.length]); // dialog check above covers open modals

  // Filtered issues - strictly active only for "assigned" tab
  const filteredIssues = useMemo(() => {
    return issues.filter((issue) => {
      // Tab filter
      if (activeTab === 'assigned' && user) {
        if (issue.assignee?.email !== user.email && issue.assignee?.id !== user.id) {
          return false;
        }
        if (issue.status === 'DONE') {
          return false;
        }
      } else if (activeTab === 'created' && user) {
        if (issue.reporter?.email !== user.email && issue.reporter?.id !== user.id) {
          return false;
        }
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          issue.title.toLowerCase().includes(q) ||
          issue.issueKey.toLowerCase().includes(q) ||
          issue.projectName?.toLowerCase().includes(q)
        );
      }

      return true;
    });
  }, [issues, activeTab, user, searchQuery]);

  // Metric Computations - strictly computed from data
  const openIssuesCount = useMemo(
    () => issues.filter((i) => i.status !== 'DONE').length,
    [issues]
  );
  const inProgressCount = useMemo(
    () => issues.filter((i) => i.status === 'IN_PROGRESS' || i.status === 'IN_REVIEW').length,
    [issues]
  );
  const dueSoonCount = useMemo(
    () =>
      issues.filter(
        (i) => (i.priority === 'CRITICAL' || i.priority === 'HIGH') && i.status !== 'DONE'
      ).length,
    [issues]
  );
  const completedCount = useMemo(
    () => issues.filter((i) => i.status === 'DONE').length,
    [issues]
  );

  const handleToggleIssueStatus = async (issue: Issue) => {
    if (pendingIssueIds.has(issue.id)) return;
    const previousStatus = issue.status;
    const newStatus: IssueStatus = previousStatus === 'DONE' ? 'TODO' : 'DONE';
    const statusLabel = (st: IssueStatus) =>
      st === 'DONE' ? 'Done' : st === 'TODO' ? 'To Do' : st.replace('_', ' ');
    const applyLocally = (st: IssueStatus) => {
      setIssues((prev) => prev.map((i) => (i.id === issue.id ? { ...i, status: st } : i)));
      dispatchLiveEvent({
        type: 'issue_updated',
        title: `Issue ${issue.issueKey} status updated`,
        description: `Status changed to ${st}`,
        issueKey: issue.issueKey,
        issue: { ...issue, status: st },
      });
    };
    const setPending = (on: boolean) =>
      setPendingIssueIds((prev) => {
        const next = new Set(prev);
        if (on) next.add(issue.id); else next.delete(issue.id);
        return next;
      });

    // Optimistic: on the Assigned tab a Done issue leaves the list at
    // once, so the Undo toast below is the way back.
    setPending(true);
    setIssues((prev) => prev.map((i) => (i.id === issue.id ? { ...i, status: newStatus } : i)));
    try {
      await api.issues.changeStatus(issue.id, newStatus);
      applyLocally(newStatus);
      toast.success(`Issue ${issue.issueKey} marked as ${statusLabel(newStatus)}`, {
        action: {
          label: 'Undo',
          onClick: () => {
            setPending(true);
            void api.issues.changeStatus(issue.id, previousStatus)
              .then(() => {
                applyLocally(previousStatus);
                toast.success(`Issue ${issue.issueKey} restored to ${statusLabel(previousStatus)}`);
              })
              .catch(() => toast.error(`Could not undo — ${issue.issueKey} is still ${statusLabel(newStatus)}`))
              .finally(() => setPending(false));
          },
        },
      });
    } catch {
      setIssues((prev) => prev.map((i) => (i.id === issue.id ? { ...i, status: previousStatus } : i)));
      toast.error(`Failed to update ${issue.issueKey} — still ${statusLabel(previousStatus)}`, {
        action: { label: 'Retry', onClick: () => void handleToggleIssueStatus(issue) },
      });
    } finally {
      setPending(false);
    }
  };

  const handleIssueCreated = (newIssue: Issue) => {
    setIssues((prev) => (prev.some((i) => i.id === newIssue.id) ? prev : [newIssue, ...prev]));
    setTotalIssueCount((prev) => prev + 1);
    setCreateIssueOpen(false);
    dispatchLiveEvent({
      type: 'issue_created',
      title: `Issue ${newIssue.issueKey} created`,
      description: newIssue.title,
      issueKey: newIssue.issueKey,
      issue: newIssue,
    });
  };

  const handleProjectCreated = (newPrj: Project) => {
    setProjects((prev) => [...prev, newPrj]);
    setSelectedProjectId(newPrj.id);
    setCreateProjectOpen(false);
  };

  const handleWorkspaceCreated = async (ws: Workspace) => {
    setWorkspaces((prev) => [ws, ...prev.filter((w) => w.id !== ws.id)]);
    setCreateWorkspaceOpen(false);
    try {
      setLoading(true);
      setLoadError(null);
      await loadForWorkspace(ws);
      setHasLoaded(true);
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Workspace created, but loading it failed.');
    } finally {
      setLoading(false);
    }
  };

  const greetingTime = () => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 18) return 'Good afternoon';
    return 'Good evening';
  };

  const todayFormatted = new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(new Date());

  const currentProject =
    projects.find((p) => p.id === selectedProjectId) || projects[0];

  // Webhooks/Integrations attach to a project. With no project the modal
  // cannot open, so say so and route to creating one instead of a dead click.
  const openWebhooks = () => {
    if (currentProject) {
      setWebhookModalOpen(true);
    } else if (selectedWorkspace) {
      toast.info('Create a project first — webhooks connect to a project.');
      setCreateProjectOpen(true);
    } else {
      toast.info('Create a workspace and project first — webhooks connect to a project.');
      setCreateWorkspaceOpen(true);
    }
  };

  // First load (or a failed first load retrying): keep the same shell,
  // but skeleton content + the workspace name once known — never zeros
  // or "no projects" that look like real empty data.
  const isInitialLoading = loading && !hasLoaded;

  // User display name strictly from authenticated context
  const userDisplayName = user?.fullName?.split(' ')[0] || user?.email?.split('@')[0] || (user ? 'Developer' : 'Guest');

  // First run: one simple screen, not an empty dashboard full of zeros.
  if (!loading && !loadError && hasLoaded && workspaces.length === 0) {
    return (
      <main className="min-h-screen bg-[#09090b] text-zinc-100 flex flex-col">
        <header className="min-h-[72px] py-3 px-6 sm:px-8 flex items-center justify-between border-b border-white/[0.08]">
          <Link href="/" className="flex items-center gap-3">
            <NeonGlassLogo size="sm" />
            <span className="text-xl font-semibold tracking-tight text-white">DevFlow</span>
          </Link>
          {isDemo && (
            <button type="button" onClick={exitDemoSandbox} className="btn-ghost text-sm">Exit demo</button>
          )}
        </header>
        <div className="flex-1 flex items-center justify-center px-6 py-16">
          <div className="w-full max-w-xl text-center">
            <h1 className="text-3xl sm:text-4xl font-semibold font-heading tracking-tight text-white leading-tight">
              Create your first workspace
            </h1>
            <p className="mt-5 text-lg leading-relaxed text-zinc-400">
              {isDemo
                ? 'You deleted the demo workspace. Create a new one — it stays in this browser.'
                : 'A workspace holds your projects and issues. Create one and you are in.'}
            </p>
            <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
              <button type="button" onClick={() => setCreateWorkspaceOpen(true)} className="btn-primary w-full sm:w-auto">
                <Plus className="w-5 h-5" /> Create workspace
              </button>
              {isDemo && (
                <button type="button" onClick={() => { enterDemoSandbox({ reset: true }); loadWorkspaceData(); }} className="btn-ghost w-full sm:w-auto">
                  Restore sample demo data
                </button>
              )}
            </div>
          </div>
        </div>
        <CreateWorkspaceModal isOpen={createWorkspaceOpen} onClose={() => setCreateWorkspaceOpen(false)} onCreated={handleWorkspaceCreated} />
      </main>
    );
  }

  return (
    <div className="h-dvh w-full bg-[#09090b] text-zinc-100 flex overflow-hidden">

      {/* ----------------- Left Navigation Sidebar ----------------- */}
      <aside
        className={`fixed md:static inset-y-0 left-0 z-50 w-80 max-w-[88vw] shrink-0 bg-[#09090b] border-r border-white/[0.08] flex flex-col justify-between transition-transform duration-200 ease-in-out ${
          mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* Sidebar Top: Logo & Main Navigation */}
        <div className="flex flex-col flex-1 min-h-0 overflow-hidden">
          {/* Logo & Brand Header */}
          <div className="min-h-[72px] py-3 px-6 flex items-center justify-between border-b border-white/[0.08]">
            <Link href="/" className="flex items-center gap-3.5 group">
              <NeonGlassLogo size="sm" />
              <div className="flex flex-col">
                <span className="font-heading font-semibold text-lg text-white tracking-tight">
                  DevFlow
                </span>
              </div>
            </Link>
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setMobileSidebarOpen(false)}
              className="md:hidden h-10 w-10 shrink-0 flex items-center justify-center text-zinc-400 hover:text-white rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Navigation Links List */}
          <div className="px-4 py-4 space-y-6">
            {/* Primary Main Section */}
            <div className="space-y-1.5">
              <Link
                href="/dashboard"
                className="flex items-center gap-3.5 px-4 py-3 rounded-xl text-sm font-semibold bg-white/[0.06] text-white transition-colors motion-reduce:transition-none"
              >
                <Home className="w-5 h-5 shrink-0" />
                <span>Dashboard</span>
              </Link>
            </div>

            {/* Section: WORK */}
            <div className="space-y-1.5">
              <div className="px-4 pb-1.5 text-[13px] text-zinc-500">
                Work
              </div>
              <button
                onClick={() => {
                  setActiveTab('assigned');
                  const el = document.getElementById('my-issues-section');
                  el?.scrollIntoView({ behavior: 'smooth' });
                }}
                className={`w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm font-medium transition-colors motion-reduce:transition-none ${
                  activeTab === 'assigned'
                    ? 'text-white bg-white/[0.06]'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Inbox className="w-5 h-5" />
                  <span>My Issues</span>
                </div>
                <span className="px-1.5 py-0.5 shrink-0 rounded bg-white/[0.08] text-xs font-mono text-zinc-400">
                  {isInitialLoading ? '—' : issues.filter((i) => (i.assignee?.email === user?.email || i.assignee?.id === user?.id) && i.status !== 'DONE').length}
                </span>
              </button>

              <button
                onClick={() => {
                  setActiveTab('all');
                  const el = document.getElementById('my-issues-section');
                  el?.scrollIntoView({ behavior: 'smooth' });
                }}
                className={`w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm font-medium transition-colors motion-reduce:transition-none ${
                  activeTab === 'all'
                    ? 'text-white bg-white/[0.06]'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03]'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <ListOrdered className="w-5 h-5" />
                  <span>All Issues</span>
                </div>
                <span className="px-1.5 py-0.5 shrink-0 rounded bg-white/[0.08] text-xs font-mono text-zinc-400">
                  {isInitialLoading ? '—' : issues.length}
                </span>
              </button>

              {currentProject ? (
                <button
                  type="button"
                  onClick={() => document.getElementById('projects-section')?.scrollIntoView({ behavior: 'smooth' })}
                  className="w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm font-medium text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03] transition-colors motion-reduce:transition-none"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <FolderGit2 className="w-5 h-5" />
                    <span>Projects</span>
                  </div>
                  <span className="px-1.5 py-0.5 shrink-0 rounded bg-white/[0.08] text-xs font-mono text-zinc-400">
                    {isInitialLoading ? '—' : projects.length}
                  </span>
                </button>
              ) : (
                <button
                  onClick={() =>
                    selectedWorkspace ? setCreateProjectOpen(true) : setCreateWorkspaceOpen(true)
                  }
                  className="w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm font-medium text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03] transition-colors motion-reduce:transition-none"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <FolderGit2 className="w-5 h-5" />
                    <span>Projects</span>
                  </div>
                  <span className="px-1.5 py-0.5 shrink-0 rounded bg-white/[0.08] text-xs font-mono text-zinc-400">
                    0
                  </span>
                </button>
              )}
            </div>

            {/* Section: TEAM */}
            <div className="space-y-1.5">
              <div className="px-4 pb-1.5 text-[13px] text-zinc-500">
                Team
              </div>
              <button
                onClick={() => {
                  const el = document.getElementById('team-section');
                  el?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm font-medium text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03] transition-colors motion-reduce:transition-none"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Users className="w-5 h-5" />
                  <span>Members</span>
                </div>
                <span className="px-1.5 py-0.5 shrink-0 rounded bg-white/[0.08] text-xs font-mono text-zinc-400">
                  {isInitialLoading ? '—' : members.length}
                </span>
              </button>

              <button
                onClick={() => {
                  const el = document.getElementById('activity-section');
                  el?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm font-medium text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03] transition-colors motion-reduce:transition-none"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Activity className="w-5 h-5" />
                  <span>Activity</span>
                </div>
              </button>
            </div>

            {/* Section: WORKSPACE */}
            <div className="space-y-1.5">
              <div className="px-4 pb-1.5 text-[13px] text-zinc-500">
                Workspace
              </div>
              <Link
                href="/settings"
                className="flex items-center gap-3.5 px-4 py-3 rounded-xl text-sm font-medium text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03] transition-colors motion-reduce:transition-none"
              >
                <Settings className="w-5 h-5" />
                <span>Settings</span>
              </Link>
              <button
                onClick={openWebhooks}
                className="w-full flex items-center justify-between px-4 py-3 rounded-xl text-sm font-medium text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.03] transition-colors motion-reduce:transition-none"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <Puzzle className="w-5 h-5" />
                  <span>Integrations</span>
                </div>
              </button>
            </div>
          </div>
        </div>

        {/* Sidebar Bottom: Active Workspace Compact Footer */}
        <div className="p-3 border-t border-white/[0.08]">
          {isInitialLoading && !selectedWorkspace ? (
            <div className="p-2 rounded-xl bg-white/[0.03] border border-white/[0.08]" role="status" aria-label="Loading workspace">
              <div className="ui-skeleton h-3.5 w-3/4" />
              <div className="ui-skeleton h-3 w-1/2 mt-2" />
              <span className="sr-only">Loading workspace…</span>
            </div>
          ) : selectedWorkspace ? (
            <div className="p-2 rounded-xl bg-white/[0.03] border border-white/[0.08] flex items-center gap-3 overflow-hidden">
              <div className="w-7 h-7 rounded-xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center font-semibold text-sm text-zinc-200 shrink-0">
                {selectedWorkspace.name?.charAt(0) || 'W'}
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <span className="text-sm font-semibold text-white truncate">
                  {selectedWorkspace.name}
                </span>
                <span className="text-xs text-zinc-500 truncate">
                  {loading && !hasLoaded
                    ? 'Loading…'
                    : `${members.length} ${members.length === 1 ? 'member' : 'members'} · ${projects.length} ${projects.length === 1 ? 'project' : 'projects'}`}
                </span>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setCreateWorkspaceOpen(true)}
              className="w-full p-2 rounded-xl bg-white/[0.03] border border-white/[0.08] text-center text-sm text-zinc-300 hover:bg-white/[0.06] transition-colors cursor-pointer"
            >
              + Create workspace
            </button>
          )}
        </div>
      </aside>

      {/* Backdrop for mobile sidebar */}
      {mobileSidebarOpen && (
        <div
          onClick={() => setMobileSidebarOpen(false)}
          className="fixed inset-0 bg-black/70 z-40 md:hidden"
        />
      )}

      {/* ----------------- Main Content Stage ----------------- */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-y-auto relative z-10">
        {/* Unified Top Navigation Bar */}
        <header className="min-h-[72px] py-3 border-b border-white/[0.08] px-4 sm:px-10 flex items-center justify-between gap-2 sm:gap-4 bg-[#09090b] sticky top-0 z-30">
          {/* Left: Mobile Toggle & Workspace Switcher */}
          <div className="flex items-center gap-2 sm:gap-4 min-w-0">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileSidebarOpen(true)}
              className="md:hidden h-11 w-11 shrink-0 flex items-center justify-center text-zinc-400 hover:text-white rounded-xl bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="relative" ref={wsMenuRef}>
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={wsDropdownOpen}
                aria-label={`Workspace: ${selectedWorkspace?.name || 'none selected'}. Switch workspace`}
                onClick={() => setWsDropdownOpen(!wsDropdownOpen)}
                className="flex items-center gap-2 sm:gap-3 h-11 px-3 sm:px-3.5 max-w-full rounded-xl bg-white/[0.04] hover:bg-white/[0.06] border border-white/[0.08] text-sm font-semibold text-zinc-200 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                <Layers className="w-5 h-5 shrink-0 text-zinc-400" />
                <span className="truncate max-w-[110px] sm:max-w-[160px]">
                  {selectedWorkspace?.name || (loading ? 'Loading workspace…' : 'Select Workspace')}
                </span>
                <ChevronDown className="w-3 h-3 shrink-0 text-zinc-400" />
              </button>

              {/* Workspace Switcher Dropdown */}
              {wsDropdownOpen && (
                <div className="absolute left-0 top-full mt-2 w-64 max-w-[calc(100vw-2rem)] p-2 rounded-2xl bg-[#101012] border border-white/[0.08] z-50">
                  <div className="px-2 py-2.5 text-[13px] text-zinc-500">
                    Switch Workspace
                  </div>
                  {workspaces.map((ws) => (
                    <button
                      key={ws.id}
                      onClick={() => switchWorkspace(ws)}
                      className={`w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-sm transition-colors motion-reduce:transition-none ${
                        selectedWorkspace?.id === ws.id
                          ? 'bg-white/[0.08] text-white font-semibold'
                          : 'text-zinc-300 hover:bg-white/[0.04]'
                      }`}
                    >
                      <span className="truncate min-w-0">{ws.name}</span>
                      {selectedWorkspace?.id === ws.id && (
                        <Check className="w-5 h-5 shrink-0 text-zinc-400" />
                      )}
                    </button>
                  ))}
                  <div className="my-1 border-t border-white/[0.08]" />
                  <button
                    type="button"
                    onClick={() => {
                      setWsDropdownOpen(false);
                      setCreateWorkspaceOpen(true);
                    }}
                    className="w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm text-zinc-300 hover:bg-white/[0.06] font-medium transition cursor-pointer"
                  >
                    <Plus className="w-5 h-5" />
                    <span>Create new workspace</span>
                  </button>
                  {selectedWorkspace && (
                    <button
                      type="button"
                      onClick={() => {
                        setWsDropdownOpen(false);
                        setCreateProjectOpen(true);
                      }}
                      className="w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm text-zinc-300 hover:bg-white/[0.06] font-medium transition cursor-pointer"
                    >
                      <Plus className="w-5 h-5" />
                      <span>Create new project</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Search: one quiet icon button, opens command palette */}
          <button
            onClick={() =>
              window.dispatchEvent(new CustomEvent('devflow:open-command-palette'))
            }
            aria-label="Search issues (Ctrl K)"
            title="Search issues (Ctrl K)"
            className="ml-auto h-11 w-11 shrink-0 rounded-xl text-zinc-400 hover:text-white hover:bg-white/[0.06] flex items-center justify-center transition-colors motion-reduce:transition-none cursor-pointer"
          >
            <Search className="w-5 h-5" />
          </button>

          {/* Right: New Issue, demo/sync state, Notifications, User Menu */}
          <div className="flex items-center gap-2 sm:gap-4 shrink-0">
            <div className="hidden lg:flex items-center" title={isDemo ? 'Demo · local' : loadError ? 'Connection error' : loading ? 'Loading' : hasLoaded ? 'Synced' : 'Not loaded'} aria-label={isDemo ? 'Demo, local only' : loadError ? 'Connection error' : loading ? 'Loading' : hasLoaded ? 'Synced' : 'Not loaded'}>
              <span
                className={`w-2 h-2 rounded-full ${
                  isDemo
                    ? 'bg-zinc-500'
                    : loadError
                      ? 'bg-rose-400'
                      : hasLoaded && !loading
                        ? 'bg-emerald-400'
                        : 'bg-amber-400'
                }`}
              />
            </div>

            {/* Current project picker: New Issue/webhooks act on this one */}
            {projects.length > 1 && (
              <select
                aria-label="Current project for new issues and webhooks"
                title="Current project for new issues and webhooks"
                value={currentProject?.id ?? ''}
                onChange={(e) => setSelectedProjectId(e.target.value)}
                className="hidden md:block h-11 min-w-0 max-w-[160px] px-2 rounded-xl bg-white/[0.04] border border-white/[0.08] text-sm text-zinc-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/40 cursor-pointer"
              >
                {projects.map((prj) => (
                  <option key={prj.id} value={prj.id}>
                    {prj.key} · {prj.name}
                  </option>
                ))}
              </select>
            )}

            {/* Exit demo must be reachable here: the global Navbar (with
                its Exit demo strip) is hidden on the dashboard. */}
            {isDemo && (
              <button
                type="button"
                onClick={exitDemoSandbox}
                className="h-11 px-3 sm:px-4 whitespace-nowrap shrink-0 rounded-xl border border-white/[0.12] text-zinc-200 hover:bg-white/[0.06] font-medium text-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                Exit demo
              </button>
            )}

            {/* New Issue Primary Button */}
            <button
              onClick={() => setCreateIssueOpen(true)}
              disabled={projects.length === 0}
              title={
                projects.length === 0
                  ? workspaces.length === 0
                    ? 'Create a workspace and project first'
                    : 'Create a project first'
                  : `Create a new issue in ${currentProject?.key ?? 'the current project'}`
              }
              className="h-11 px-3 sm:px-4 whitespace-nowrap shrink-0 rounded-xl bg-zinc-100 hover:bg-white text-zinc-900 font-semibold text-sm flex items-center gap-2 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 disabled:bg-zinc-800 disabled:text-zinc-400 disabled:hover:bg-zinc-800 disabled:cursor-not-allowed"
            >
              <Plus className="w-5 h-5" />
              <span className="hidden sm:inline">New Issue</span>
            </button>

            {/* Global Notification Center */}
            <NotificationCenter />

            {/* User Profile Avatar & Dropdown */}
            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={userDropdownOpen}
                aria-label="Account menu"
                onClick={() => setUserDropdownOpen(!userDropdownOpen)}
                className="flex items-center gap-3 h-11 w-11 shrink-0 justify-center rounded-xl hover:bg-white/[0.05] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                <div className="w-7 h-7 rounded-xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center font-semibold text-sm text-white">
                  {user?.fullName?.charAt(0) || user?.email?.charAt(0) || 'U'}
                </div>
                </button>

              {userDropdownOpen && (
                <div className="absolute right-0 top-full mt-2 w-56 max-w-[calc(100vw-2rem)] p-2 rounded-2xl bg-[#101012] border border-white/[0.08] z-50">
                  <div className="px-4 py-3 border-b border-white/[0.08] mb-1">
                    <div className="text-sm font-semibold text-white truncate">
                      {user?.fullName || 'Authenticated User'}
                    </div>
                    <div className="text-xs text-zinc-400 truncate">
                      {user?.email || 'user@example.com'}
                    </div>
                  </div>
                  <Link
                    href="/settings"
                    onClick={() => setUserDropdownOpen(false)}
                    className="flex items-center gap-3 px-4 py-3 rounded-xl text-sm text-zinc-300 hover:text-white hover:bg-white/[0.06] transition"
                  >
                    <Settings className="w-5 h-5" />
                    <span>Account Settings</span>
                  </Link>
                  {isDemo ? (
                    <button
                      onClick={() => {
                        setUserDropdownOpen(false);
                        exitDemoSandbox();
                      }}
                      className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm text-zinc-200 hover:bg-white/[0.06] transition"
                    >
                      <Zap className="w-5 h-5 text-zinc-400" />
                      <span>Exit demo</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        setUserDropdownOpen(false);
                        enterDemoSandbox();
                        toast.success('Demo sandbox — your real session is kept and restored when you exit');
                      }}
                      className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm text-zinc-200 hover:bg-white/[0.06] transition"
                    >
                      <Zap className="w-5 h-5 text-zinc-400" />
                      <span>Switch to Sandbox</span>
                    </button>
                  )}
                  <div className="my-1 border-t border-white/[0.08]" />
                  <button
                    onClick={() => {
                      setUserDropdownOpen(false);
                      logout();
                      router.push('/login');
                    }}
                    className="w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm text-zinc-300 hover:bg-white/[0.06] transition"
                  >
                    <LogOut className="w-5 h-5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* ----------------- Workspace Content Body ----------------- */}
        <main className="flex-1 min-w-0 p-4 sm:p-8 lg:p-10 max-w-[1600px] w-full mx-auto space-y-12">
          {loadError && (
            <div role="alert" className="p-6 rounded-2xl bg-[#101012] border border-rose-900/60 text-base text-zinc-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <span>
                Could not load your workspace data. {loadError}
                {isDemo ? '' : ' Your real data was not replaced with demo data.'}
              </span>
              <button
                type="button"
                onClick={() => loadWorkspaceData(selectedWorkspace?.id)}
                className="shrink-0 whitespace-nowrap h-11 px-4 rounded-xl bg-white text-zinc-950 text-sm font-semibold cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
              >
                Retry
              </button>
            </div>
          )}

          {/* Greeting & Date Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div>
              <h1 className="text-3xl sm:text-4xl font-semibold font-heading tracking-tight text-white">
                {greetingTime()}, {userDisplayName}
              </h1>
              <p className="text-base text-zinc-400 mt-1 truncate" title={selectedWorkspace?.name}>
                {selectedWorkspace?.name || (loading ? 'Loading your workspace…' : 'Your Workspace')}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-3 h-11 px-4 whitespace-nowrap rounded-xl bg-white/[0.03] border border-white/[0.08] text-sm font-mono text-zinc-400">
                <Calendar className="w-5 h-5" />
                <span>{todayFormatted}</span>
              </div>
              <button
                onClick={openWebhooks}
                className="h-11 px-4 whitespace-nowrap shrink-0 rounded-xl bg-white/[0.03] hover:bg-white/[0.05] border border-white/[0.08] text-zinc-400 hover:text-zinc-200 text-sm font-medium flex items-center gap-2 transition-colors motion-reduce:transition-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
              >
                <Puzzle className="w-5 h-5" />
                <span>Webhooks</span>
              </button>
            </div>
          </div>

          {/* ----------------- 4 Clean Metric KPI Cards ----------------- */}
          <div className="ui-fade-up grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {/* Card 1: Open Issues */}
            <div className="p-7 rounded-2xl bg-[#101012] border border-white/[0.08] hover:border-white/[0.16] transition-colors motion-reduce:transition-none">
              <div className="flex items-center justify-between mb-4">
                <span className="text-sm text-zinc-500">
                  Open Issues
                </span>
              </div>
              <div className="text-3xl font-semibold font-heading text-white" aria-busy={isInitialLoading}>
                {isInitialLoading ? <div className="ui-skeleton h-9 w-14" role="status" aria-label="Loading" /> : openIssuesCount}
              </div>
              <div className="text-sm text-zinc-500 mt-1">
                {isInitialLoading ? 'Loading…' : openIssuesCount === 0 ? 'No open issues' : `${openIssuesCount} not done yet`}
              </div>
            </div>

            {/* Card 2: In Progress */}
            <div className="p-7 rounded-2xl bg-[#101012] border border-white/[0.08] hover:border-white/[0.16] transition-colors motion-reduce:transition-none">
              <div className="flex items-center justify-between mb-4">
                <span className="text-sm text-zinc-500">
                  In Progress
                </span>
              </div>
              <div className="text-3xl font-semibold font-heading text-white" aria-busy={isInitialLoading}>
                {isInitialLoading ? <div className="ui-skeleton h-9 w-14" role="status" aria-label="Loading" /> : inProgressCount}
              </div>
              <div className="text-sm text-zinc-500 mt-1">
                {isInitialLoading ? 'Loading…' : inProgressCount === 0 ? 'No active work' : `${inProgressCount} currently active`}
              </div>
            </div>

            {/* Card 3: High priority */}
            <div className="p-7 rounded-2xl bg-[#101012] border border-white/[0.08] hover:border-white/[0.16] transition-colors motion-reduce:transition-none">
              <div className="flex items-center justify-between mb-4">
                <span className="text-sm text-zinc-500">
                  High priority
                </span>
              </div>
              <div className="text-3xl font-semibold font-heading text-white" aria-busy={isInitialLoading}>
                {isInitialLoading ? <div className="ui-skeleton h-9 w-14" role="status" aria-label="Loading" /> : dueSoonCount}
              </div>
              <div className="text-sm text-zinc-500 mt-1">
                {isInitialLoading ? 'Loading…' : dueSoonCount === 0 ? 'None high/critical' : `${dueSoonCount} high priority`}
              </div>
            </div>

            {/* Card 4: Completed */}
            <div className="p-7 rounded-2xl bg-[#101012] border border-white/[0.08] hover:border-white/[0.16] transition-colors motion-reduce:transition-none">
              <div className="flex items-center justify-between mb-4">
                <span className="text-sm text-zinc-500">
                  Completed
                </span>
              </div>
              <div className="text-3xl font-semibold font-heading text-white" aria-busy={isInitialLoading}>
                {isInitialLoading ? <div className="ui-skeleton h-9 w-14" role="status" aria-label="Loading" /> : completedCount}
              </div>
              <div className="text-sm text-zinc-300 mt-1">
                {isInitialLoading ? 'Loading…' : completedCount === 0 ? '0 completed' : `${completedCount} issues closed`}
              </div>
            </div>
          </div>

          {/* ----------------- 2-Column: My Issues Table + Recent Activity ----------------- */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left 8 Cols: "My Issues" Table */}
            <div
              id="my-issues-section"
              className="lg:col-span-8 p-6 sm:p-8 rounded-2xl bg-[#101012] border border-white/[0.08]"
            >
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 pb-5 border-b border-white/[0.08]">
                <div>
                  <h2 className="text-lg font-semibold text-white">My Issues</h2>
                  <p className="text-sm text-zinc-500 mt-0.5">
                    {activeTab === 'assigned' ? 'Active assigned work' : 'All issues in workspace'}
                  </p>
                </div>

                {/* Filter Pills */}
                <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.04] border border-white/[0.08] w-full sm:w-auto" role="group" aria-label="Issue filter">
                  <button
                    type="button"
                    aria-pressed={activeTab === 'assigned'}
                    onClick={() => setActiveTab('assigned')}
                    className={`flex-1 sm:flex-none whitespace-nowrap px-3 sm:px-4 py-2.5 rounded-lg text-sm font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                      activeTab === 'assigned'
                        ? 'bg-white/[0.08] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Assigned
                  </button>
                  <button
                    type="button"
                    aria-pressed={activeTab === 'created'}
                    onClick={() => setActiveTab('created')}
                    className={`flex-1 sm:flex-none whitespace-nowrap px-3 sm:px-4 py-2.5 rounded-lg text-sm font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                      activeTab === 'created'
                        ? 'bg-white/[0.08] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    Created
                  </button>
                  <button
                    type="button"
                    aria-pressed={activeTab === 'all'}
                    onClick={() => setActiveTab('all')}
                    className={`flex-1 sm:flex-none whitespace-nowrap px-3 sm:px-4 py-2.5 rounded-lg text-sm font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 ${
                      activeTab === 'all'
                        ? 'bg-white/[0.08] text-white'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    All
                  </button>
                </div>
              </div>

              <div className="relative mt-4 max-w-md">
                <Search className="w-5 h-5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <input
                  type="text"
                  aria-label="Search issues in this workspace"
                  placeholder="Search issues in this workspace…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-11 bg-[#09090b] border border-white/[0.08] focus:border-white/[0.25] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/30 rounded-xl pl-9 pr-3 text-sm text-zinc-100 placeholder-zinc-500 transition-colors"
                />
              </div>

              {/* Table Content */}
              <div className="overflow-x-auto mt-5">
                {loading ? (
                  <div aria-busy="true">
                    <p role="status" className="text-sm text-zinc-500 pt-1">
                      Loading issues{selectedWorkspace ? ` in ${selectedWorkspace.name}` : ''}…
                    </p>
                    <SkeletonRows rows={5} />
                  </div>
                ) : filteredIssues.length === 0 ? (
                  <div className="ui-empty ui-fade-up mt-4 px-5 py-14 text-center space-y-3.5">
                    <p className="text-sm text-zinc-400">
                      {activeTab === 'assigned' ? 'No active issues assigned to you.' : 'No issues found in this workspace.'}
                    </p>
                    {projects.length > 0 ? (
                      <button
                        onClick={() => setCreateIssueOpen(true)}
                        className="text-sm font-semibold text-zinc-300 hover:underline cursor-pointer"
                      >
                        + Create an issue
                      </button>
                    ) : (
                      <button
                        onClick={() =>
                          selectedWorkspace ? setCreateProjectOpen(true) : setCreateWorkspaceOpen(true)
                        }
                        className="text-sm font-semibold text-zinc-300 hover:underline cursor-pointer"
                      >
                        {selectedWorkspace ? '+ Create a project first' : '+ Create a workspace first'}
                      </button>
                    )}
                  </div>
                ) : (
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead>
                      <tr className="text-[13px] font-semibold text-zinc-500 border-b border-white/[0.08]">
                        <th scope="col" className="pb-3 pl-2 w-10"><span className="sr-only">Done</span></th>
                        <th className="pb-3 pr-4 min-w-[80px]">ID</th>
                        <th className="pb-3 pr-4">Title</th>
                        <th className="pb-3 pr-4 hidden xl:table-cell">Project</th>
                        <th className="pb-3 pr-4">Priority</th>
                        <th className="pb-3 pr-4">Status</th>
                        <th className="pb-3 text-right pr-2 hidden lg:table-cell">Updated</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.08]">
                      {filteredIssues.slice(0, 8).map((issue) => (
                        <tr
                          key={issue.id}
                          className="group hover:bg-white/[0.02] transition-colors"
                        >
                          <td className="py-2 pl-1">
                            <button
                              type="button"
                              role="checkbox"
                              aria-checked={issue.status === 'DONE'}
                              aria-busy={pendingIssueIds.has(issue.id)}
                              disabled={pendingIssueIds.has(issue.id)}
                              onClick={() => void handleToggleIssueStatus(issue)}
                              aria-label={
                                issue.status === 'DONE'
                                  ? `Reopen issue ${issue.issueKey} (currently Done)`
                                  : `Mark issue ${issue.issueKey} as Done`
                              }
                              title={
                                issue.status === 'DONE'
                                  ? `Reopen ${issue.issueKey}`
                                  : `Mark ${issue.issueKey} as Done`
                              }
                              className="h-9 w-9 min-h-0 shrink-0 rounded-lg flex items-center justify-center cursor-pointer disabled:opacity-50 disabled:cursor-wait focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                            >
                              <span
                                aria-hidden="true"
                                className={`w-5 h-5 rounded border flex items-center justify-center transition-colors motion-reduce:transition-none ${
                                  issue.status === 'DONE'
                                    ? 'bg-white border-white text-zinc-950'
                                    : 'border-zinc-600 hover:border-zinc-400 bg-black/40'
                                }`}
                              >
                                {issue.status === 'DONE' && <Check className="w-3 h-3 stroke-[3]" />}
                              </span>
                            </button>
                          </td>
                          <td className="py-3 pr-4 font-mono font-semibold text-zinc-400 whitespace-nowrap">
                            <Link
                              href={`/issues/${issue.id}`}
                              className="hover:text-zinc-300 transition"
                            >
                              {issue.issueKey}
                            </Link>
                          </td>
                          <td className="py-3 pr-4 font-medium text-zinc-200 max-w-[260px] truncate" title={issue.title}>
                            <Link
                              href={`/issues/${issue.id}`}
                              className="hover:text-white transition"
                            >
                              {issue.title}
                            </Link>
                          </td>
                          <td className="py-3 pr-4 hidden xl:table-cell max-w-[140px] truncate">
                            <span className="text-[13px] text-zinc-400">
                              {issue.projectName || 'General'}
                            </span>
                          </td>
                          <td className="py-3 pr-4">
                            <span className="inline-flex items-center gap-2 text-[13px] whitespace-nowrap text-zinc-300">
                              <span className={`w-2 h-2 rounded-full ${PRIORITY_DOT_CLASS[issue.priority]}`} />
                              {PRIORITY_LABEL[issue.priority]}
                            </span>
                          </td>
                          <td className="py-3 pr-4">
                            {issue.status === 'DONE' ? (
                              <span className="inline-flex items-center gap-2 text-[13px] whitespace-nowrap text-zinc-300"><span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />Done</span>
                            ) : issue.status === 'IN_PROGRESS' ? (
                              <span className="inline-flex items-center gap-2 text-[13px] whitespace-nowrap text-zinc-300"><span className="w-1.5 h-1.5 rounded-full bg-sky-400" />In Progress</span>
                            ) : issue.status === 'IN_REVIEW' ? (
                              <span className="inline-flex items-center gap-2 text-[13px] whitespace-nowrap text-zinc-300"><span className="w-1.5 h-1.5 rounded-full bg-amber-400" />Review</span>
                            ) : (
                              <span className="inline-flex items-center gap-2 text-[13px] whitespace-nowrap text-zinc-300"><span className="w-1.5 h-1.5 rounded-full bg-zinc-400" />Todo</span>
                            )}
                          </td>
                          <td className="py-3 text-right pr-2 font-mono hidden lg:table-cell text-zinc-500 text-[13px]">
                            {issue.updatedAt ? new Date(issue.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Recent'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Table Footer */}
              {filteredIssues.length > 0 && (
                <div className="pt-4 mt-4 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-sm">
                  <span className="text-zinc-500">
                    Showing {Math.min(filteredIssues.length, 8)} of {filteredIssues.length}
                    {totalIssueCount > issues.length
                      ? ` · metrics cover the first 100 issues per project (${issues.length} of ${totalIssueCount} loaded)`
                      : ''}
                  </span>
                  {selectedWorkspace && (
                    <Link
                      href={`/workspaces/${selectedWorkspace.id}`}
                      className="whitespace-nowrap shrink-0 text-zinc-300 hover:text-zinc-200 font-semibold flex items-center gap-1 group transition rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                    >
                      <span>View workspace</span>
                      <ArrowRight className="w-5 h-5 group-hover:translate-x-0.5 transition-transform" />
                    </Link>
                  )}
                </div>
              )}
            </div>

            {/* Right 4 Cols: "Recent Activity" Timeline */}
            <div
              id="activity-section"
              className="lg:col-span-4 p-6 sm:p-8 rounded-2xl bg-[#101012] border border-white/[0.08]"
            >
              <div className="flex items-center justify-between pb-5 border-b border-white/[0.08]">
                <div>
                  <h2 className="text-lg font-semibold text-white">Activity</h2>
                  <p className="text-sm text-zinc-500 mt-0.5">{isDemo ? 'Demo activity · local only' : 'Workspace events'}</p>
                </div>
              </div>

              {/* Timeline Stream */}
              {isInitialLoading ? (
                <SkeletonRows rows={4} />
              ) : activities.length === 0 ? (
                <div className="py-12 text-center text-sm text-zinc-500">
                  No recent activity recorded yet.
                </div>
              ) : (
                <div className="relative pl-5 space-y-5 mt-5 before:absolute before:left-2 before:top-2 before:bottom-2 before:w-px before:bg-white/[0.08]">
                  {activities.map((act) => (
                    <div key={act.id} className="relative">
                      {/* Avatar Node */}
                      <div
                        className="absolute -left-5 top-0.5 w-5 h-5 rounded-full bg-white/[0.06] border border-white/[0.08] flex items-center justify-center font-medium text-[8px] text-zinc-300"
                      >
                        {act.user.charAt(0)}
                      </div>

                      <div className="space-y-1.5">
                        <div className="text-sm leading-relaxed">
                          <span className="font-medium text-white">{act.user}</span>{' '}
                          <span className="text-zinc-400">{act.action}</span>
                        </div>
                        <div className="text-sm text-zinc-300 font-normal truncate max-w-[240px]" title={act.target}>
                          {act.target}
                        </div>
                        <div className="text-[13px] font-mono text-zinc-500">{act.time}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-5 mt-5 border-t border-white/[0.08]">
                <button
                  onClick={openWebhooks}
                  className="w-full min-h-11 px-4 py-3 whitespace-nowrap rounded-xl bg-white/[0.03] hover:bg-white/[0.05] border border-white/[0.08] text-sm font-medium text-zinc-400 hover:text-zinc-200 transition flex items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                >
                  <Puzzle className="w-5 h-5" />
                  <span>Configure Webhooks</span>
                </button>
              </div>
            </div>
          </div>

          {/* ----------------- Bottom Row: Active Projects & Team Members ----------------- */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left 7 Cols: Active Projects Grid */}
            <div id="projects-section" className="lg:col-span-7 p-6 sm:p-8 rounded-2xl bg-[#101012] border border-white/[0.08] space-y-5 scroll-mt-24">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
                <div>
                  <h2 className="text-lg font-semibold text-white">Projects</h2>
                  <p className="text-sm text-zinc-500 mt-0.5">Active engineering modules</p>
                </div>
                <button
                  onClick={() =>
                    selectedWorkspace ? setCreateProjectOpen(true) : setCreateWorkspaceOpen(true)
                  }
                  className="h-11 px-4 whitespace-nowrap shrink-0 rounded-xl bg-white/[0.04] hover:bg-white/[0.06] border border-white/[0.08] text-sm font-semibold text-white flex items-center gap-2 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
                >
                  <Plus className="w-5 h-5" />
                  <span>New</span>
                </button>
              </div>

              {isInitialLoading ? (
                <SkeletonRows rows={3} />
              ) : projects.length === 0 ? (
                <div className="py-8 text-center text-sm text-zinc-500">
                  {selectedWorkspace ? 'No projects in this workspace.' : 'No workspace yet.'}{' '}
                  <button
                    onClick={() =>
                      selectedWorkspace ? setCreateProjectOpen(true) : setCreateWorkspaceOpen(true)
                    }
                    className="text-zinc-300 hover:underline"
                  >
                    {selectedWorkspace ? 'Create one' : 'Create a workspace'}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {projects.map((prj) => {
                    const prjIssues = issues.filter((i) => i.projectId === prj.id);
                    const doneCount = prjIssues.filter((i) => i.status === 'DONE').length;
                    const total = prjIssues.length;
                    const percent = total === 0 ? 0 : Math.round((doneCount / total) * 100);

                    return (
                      <Link
                        key={prj.id}
                        href={`/projects/${prj.id}/issues`}
                        onClick={() => setSelectedProjectId(prj.id)}
                        className="p-6 rounded-xl bg-white/[0.02] hover:bg-white/[0.04] border border-white/[0.08] hover:border-white/[0.16] transition-colors motion-reduce:transition-none space-y-4 group block"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-sm font-semibold text-zinc-300">
                            {prj.key}
                          </span>
                          <ChevronRight className="w-5 h-5 text-zinc-500 group-hover:text-zinc-300 group-hover:translate-x-0.5 transition-colors motion-reduce:transition-none" />
                        </div>
                        <div>
                          <div className="text-base font-semibold text-white">
                            {prj.name}
                          </div>
                          <div className="text-[13px] text-zinc-500 line-clamp-1 mt-0.5">
                            {prj.description || 'Engineering service module'}
                          </div>
                        </div>
                        <div className="space-y-1.5.5 pt-1">
                          <div className="flex items-center justify-between text-xs font-mono text-zinc-500">
                            <span>{doneCount} of {total}</span>
                            <span>{percent}%</span>
                          </div>
                          <div className="w-full h-1 rounded bg-white/[0.08] overflow-hidden">
                            <div
                              className="h-full bg-zinc-200 rounded transition-colors motion-reduce:transition-none duration-300"
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right 5 Cols: Team Members */}
            <div id="team-section" className="lg:col-span-5 p-6 sm:p-8 rounded-2xl bg-[#101012] border border-white/[0.08] space-y-5 scroll-mt-24">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/[0.08]">
                <div>
                  <h2 className="text-lg font-semibold text-white">Team</h2>
                  <p className="text-sm text-zinc-500 mt-0.5">{isInitialLoading ? 'Loading…' : `${members.length} ${members.length === 1 ? 'member' : 'members'}`}</p>
                </div>
                {selectedWorkspace && (
                  <Link href={`/workspaces/${selectedWorkspace.id}#invite`} className="h-11 px-3 sm:px-4 whitespace-nowrap shrink-0 rounded-xl bg-white/[0.04] hover:bg-white/[0.06] border border-white/[0.08] text-sm font-semibold text-white flex items-center gap-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40">
                    <Plus className="w-4 h-4" /><span>Invite member</span>
                  </Link>
                )}
              </div>

              {isInitialLoading ? (
                <SkeletonRows rows={3} />
              ) : members.length === 0 ? (
                <div className="py-8 text-center text-sm text-zinc-500">
                  No members in workspace.
                </div>
              ) : (
                <div className="space-y-3.5">
                  {members.map((mem) => (
                    <div
                      key={mem.id}
                      className="p-3 rounded-xl bg-white/[0.02] border border-white/[0.08] flex items-center justify-between gap-3 min-w-0"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <div className="relative shrink-0">
                          <div className="w-11 h-11 rounded-xl bg-white/[0.06] border border-white/[0.08] flex items-center justify-center font-semibold text-sm text-white">
                            {mem.user?.fullName?.charAt(0) || mem.user?.email?.charAt(0) || 'U'}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-white truncate">
                            {mem.user?.fullName || 'Team Member'}
                          </div>
                          <div className="text-xs text-zinc-500 truncate">
                            {mem.user?.email || 'email@example.com'}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`text-xs font-mono px-2 py-0.5 rounded border shrink-0 whitespace-nowrap ${
                          'bg-white/[0.04] text-zinc-400 border-white/[0.08]'
                        }`}
                      >
                        {mem.role}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </main>
      </div>

      {/* ----------------- Dialog Modals ----------------- */}
      {currentProject && (
        <CreateIssueModal
          projectId={currentProject.id}
          projectKey={currentProject.key}
          labels={[]}
          members={members}
          isOpen={createIssueOpen}
          onClose={() => setCreateIssueOpen(false)}
          onCreated={handleIssueCreated}
        />
      )}

      <CreateWorkspaceModal
        isOpen={createWorkspaceOpen}
        onClose={() => setCreateWorkspaceOpen(false)}
        onCreated={handleWorkspaceCreated}
      />

      {selectedWorkspace && (
        <CreateProjectModal
          workspaceId={selectedWorkspace.id}
          isOpen={createProjectOpen}
          onClose={() => setCreateProjectOpen(false)}
          onCreated={handleProjectCreated}
        />
      )}

      {currentProject && (
        <GitHubWebhookModal
          projectName={currentProject.name}
          projectKey={currentProject.key}
          isOpen={webhookModalOpen}
          onClose={() => setWebhookModalOpen(false)}
        />
      )}
    </div>
  );
}
