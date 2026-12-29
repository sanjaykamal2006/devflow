'use client';

import React, { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/auth-context';
import { Workspace } from '@/types';
import { api } from '@/lib/api';
import { BrandLogo } from './BrandLogo';
import {
  Layers,
  LogOut,
  Settings,
  Plus,
  ChevronDown,
  Check,
  Search,
  Keyboard,
} from 'lucide-react';
import { ShortcutsModal } from './ShortcutsModal';
import { CreateWorkspaceModal } from './CreateWorkspaceModal';
import { NotificationCenter } from './NotificationCenter';

export function Navbar() {
  const { user, logout, isDemo, exitDemoSandbox } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [wsDropdownOpen, setWsDropdownOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [createWorkspaceOpen, setCreateWorkspaceOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (user) {
      api.workspaces.list()
        .then(setWorkspaces)
        .catch(() => setWorkspaces([]));
    } else {
      setWorkspaces([]);
    }
  }, [user, pathname, isDemo]);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setWsDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Listen for shortcuts modal events
  useEffect(() => {
    const handleOpenShortcuts = () => setShortcutsOpen(true);
    window.addEventListener('devflow:open-shortcuts', handleOpenShortcuts);
    return () => window.removeEventListener('devflow:open-shortcuts', handleOpenShortcuts);
  }, []);

  // Hide global app navbar on public landing, login, register, and dedicated dashboard pages
  if (pathname === '/' || pathname === '/login' || pathname === '/register' || pathname === '/dashboard') {
    return null;
  }

  // Find active workspace from path if present: /workspaces/[id] or /projects/[id]
  const currentWorkspaceId = workspaces.find((ws) => pathname.includes(ws.id))?.id;
  // No silent first-workspace fallback: off a workspace/project page
  // the switcher honestly says "Select Workspace".
  const currentWorkspace = workspaces.find((ws) => ws.id === currentWorkspaceId);

  const handleOpenCommandPalette = () => {
    window.dispatchEvent(new CustomEvent('devflow:open-command-palette'));
  };

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-white/10 bg-[#09090b]">
        {/* Demo mode strip: data is local to this browser */}
        {isDemo && (
          <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-3 px-3 sm:px-6 py-1.5 border-b border-white/10 text-zinc-300 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" aria-hidden="true" />
              <span className="font-medium text-zinc-200 shrink-0">Demo</span>
              <span className="text-zinc-500 hidden md:inline truncate">Data stays in this browser</span>
            </div>
            <button
              type="button"
              onClick={exitDemoSandbox}
              className="shrink-0 px-2.5 py-0.5 rounded-md border border-white/15 text-zinc-200 hover:bg-white/[0.06] font-medium text-[11px] transition-colors cursor-pointer flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
            >
              <span>Exit demo</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>
        )}

        {/* Main bar */}
        <div className="mx-auto w-full max-w-7xl px-3 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4 text-zinc-100">
          {/* Left: brand and workspace switcher */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <Link
              href="/dashboard"
              className="hover:opacity-90 transition-opacity p-1.5 rounded-md hover:bg-white/[0.06] flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
              title="DevFlow Dashboard"
            >
              <BrandLogo size="md" showText={true} />
            </Link>

            <span className="text-zinc-700 select-none hidden sm:inline font-mono text-xs">/</span>

            {/* Workspace switcher */}
            <div className="relative" ref={dropdownRef}>
              <button
                onClick={() => setWsDropdownOpen(!wsDropdownOpen)}
                aria-haspopup="true"
                aria-expanded={wsDropdownOpen}
                aria-label="Select workspace"
                className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] hover:border-white/20 text-xs font-medium text-zinc-200 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
              >
                <Layers className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
                <span className="max-w-[100px] sm:max-w-[140px] truncate">
                  {currentWorkspace ? currentWorkspace.name : 'Select Workspace'}
                </span>
                <ChevronDown
                  className={`w-3 h-3 text-zinc-400 shrink-0 transition-transform duration-200 ${
                    wsDropdownOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {wsDropdownOpen && (
                <div className="absolute left-0 mt-2 w-64 bg-[#101012] border border-white/10 rounded-xl p-1.5 z-50">
                  <div className="px-3 py-1.5 text-[10px] uppercase font-mono text-zinc-400 tracking-wider flex items-center justify-between">
                    <span>Workspaces</span>
                    <span className="text-zinc-400 font-normal">{workspaces.length} total</span>
                  </div>
                  <div className="max-h-60 overflow-y-auto py-0.5 space-y-0.5">
                    {workspaces.map((ws) => (
                      <Link
                        key={ws.id}
                        href={`/workspaces/${ws.id}`}
                        onClick={() => setWsDropdownOpen(false)}
                        className={`flex items-center justify-between px-3 py-2 text-xs rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50 ${
                          ws.id === currentWorkspace?.id
                            ? 'bg-white/[0.1] text-white font-medium'
                            : 'text-zinc-300 hover:bg-white/[0.06] hover:text-white'
                        }`}
                      >
                        <span className="truncate">{ws.name}</span>
                        {ws.id === currentWorkspace?.id && (
                          <Check className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
                        )}
                      </Link>
                    ))}
                  </div>
                  <div className="border-t border-white/[0.08] my-1" />
                  <button
                    type="button"
                    onClick={() => {
                      setWsDropdownOpen(false);
                      setCreateWorkspaceOpen(true);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-zinc-400 hover:text-zinc-300 hover:bg-white/[0.04] rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Create New Workspace</span>
                  </button>
                </div>
              )}
            </div>

            {/* Segmented Navigation Links */}
            <nav className="hidden lg:flex items-center gap-1 ml-1">
              <Link
                href="/dashboard"
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  pathname === '/dashboard'
                    ? 'bg-white/[0.08] text-white'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
                }`}
              >
                Dashboard
              </Link>
              {currentWorkspace && (
                <Link
                  href={`/workspaces/${currentWorkspace.id}`}
                  className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                    pathname.startsWith('/workspaces')
                      ? 'bg-white/[0.08] text-white'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.04]'
                  }`}
                >
                  Projects
                </Link>
              )}
            </nav>
          </div>

          {/* Center: command palette search (⌘K) */}
          <div className="flex-1 max-w-sm hidden sm:block">
            <button
              type="button"
              onClick={handleOpenCommandPalette}
              className="w-full flex items-center justify-between px-3.5 py-1.5 text-xs text-zinc-400 bg-[#101012] hover:bg-white/[0.06] border border-white/10 hover:border-white/20 rounded-md transition-colors duration-150 group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Search className="w-3.5 h-3.5 text-zinc-400 group-hover:text-zinc-400 transition-colors shrink-0" aria-hidden="true" />
                <span className="text-zinc-400 group-hover:text-zinc-200 truncate">Search or jump to...</span>
              </div>
              <kbd className="flex items-center gap-0.5 px-2 py-0.5 text-[10px] font-mono text-zinc-400 group-hover:text-zinc-300 bg-white/[0.08] border border-white/[0.08] rounded-md shrink-0">
                <span>⌘</span>K
              </kbd>
            </button>
          </div>

          {/* Right: shortcuts, profile and actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Mobile search trigger */}
            <button
              type="button"
              onClick={handleOpenCommandPalette}
              className="sm:hidden p-2 rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.08] border border-transparent hover:border-white/[0.08] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
              aria-label="Open command palette"
            >
              <Search className="w-4 h-4" />
            </button>

            {/* Notification Center */}
            <NotificationCenter />

            {/* Keyboard Shortcuts Trigger Button */}
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              className="p-2 rounded-md text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.08] transition-colors cursor-pointer hidden md:flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
              aria-label="Keyboard Shortcuts"
              title="Keyboard Shortcuts (?)"
            >
              <Keyboard className="w-4 h-4" aria-hidden="true" />
            </button>

            {user ? (
              <div className="flex items-center gap-1 sm:gap-2">
                <Link
                  href="/settings"
                  className="text-zinc-400 hover:text-zinc-200 p-2 rounded-md hover:bg-white/[0.08] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                  aria-label="Settings"
                  title="Workspace Settings"
                >
                  <Settings className="w-4 h-4" aria-hidden="true" />
                </Link>

                <div className="flex items-center gap-2 pl-1 sm:pl-2 border-l border-white/[0.08]">
                  <div
                    className="w-7 h-7 rounded-full bg-white/[0.06] border border-white/10 flex items-center justify-center text-xs font-mono font-semibold text-zinc-200 tabular-nums select-none transition-colors"
                    title={user.fullName}
                  >
                    {user.fullName.charAt(0).toUpperCase()}
                  </div>
                  <span className="text-xs font-medium text-zinc-200 hidden xl:inline max-w-[110px] truncate">
                    {user.fullName}
                  </span>
                  <button
                    onClick={logout}
                    className="text-zinc-500 hover:text-rose-400 p-1.5 rounded-md hover:bg-rose-500/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                    aria-label="Log out"
                    title="Log out"
                  >
                    <LogOut className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs">
                <Link
                  href="/login"
                  className="text-zinc-400 hover:text-zinc-200 px-3 py-1.5 rounded-md hover:bg-white/[0.06] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                >
                  Log In
                </Link>
                <Link
                  href="/register"
                  className="px-4 py-1.5 bg-white text-zinc-950 font-semibold rounded-md hover:bg-zinc-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                >
                  Sign Up
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Global Keyboard Shortcuts Modal */}
      <ShortcutsModal isOpen={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <CreateWorkspaceModal
        isOpen={createWorkspaceOpen}
        onClose={() => setCreateWorkspaceOpen(false)}
        onCreated={(ws) => {
          setWorkspaces((prev) => [ws, ...prev.filter((w) => w.id !== ws.id)]);
          router.push(`/workspaces/${ws.id}`);
        }}
      />
    </>
  );
}
