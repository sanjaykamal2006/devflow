'use client';

import React, { useState, useEffect, useRef } from 'react';
import { liveEvents, LiveEvent } from '@/lib/live-events';
import {
  Bell,
  GitPullRequest,
  CheckCircle2,
  Webhook,
  MessageSquare,
  CircleDot,
  AlertCircle,
  MoreVertical,
} from 'lucide-react';

const LAST_SEEN_KEY = 'devflow_notifications_last_seen';

export function NotificationCenter() {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState<LiveEvent[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const isOpenRef = useRef(false);

  useEffect(() => {
    const list = liveEvents.getNotifications();
    setNotifications(list);
    // Unread = events newer than the last time the panel was opened in
    // this browser. Nothing is fabricated.
    let lastSeen = 0;
    try {
      lastSeen = Number(localStorage.getItem(LAST_SEEN_KEY) || 0);
    } catch {
      lastSeen = 0;
    }
    setUnreadCount(
      list.filter((n) => new Date(n.timestamp).getTime() > lastSeen).length
    );

    const unsubscribe = liveEvents.subscribe((newEvent) => {
      setNotifications((prev) => [newEvent, ...prev.filter((p) => p.id !== newEvent.id)].slice(0, 50));
      if (!isOpenRef.current) {
        setUnreadCount((prev) => prev + 1);
      } else {
        try {
          localStorage.setItem(LAST_SEEN_KEY, String(Date.now()));
        } catch {}
      }
    });

    return () => unsubscribe();
  }, []);

  // Close panel on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setOptionsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  // Close on Escape key
  useEffect(() => {
    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
        setOptionsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('keydown', handleEscape);
    }
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen]);

  const handleClearAll = () => {
    liveEvents.clearAllNotifications();
    setNotifications([]);
    setUnreadCount(0);
    setOptionsOpen(false);
  };

  const getEventIcon = (type: LiveEvent['type']) => {
    switch (type) {
      case 'github_activity':
        return <GitPullRequest className="w-3 h-3 text-zinc-400" />;
      case 'issue_updated':
        return <CheckCircle2 className="w-3 h-3 text-emerald-400" />;
      case 'webhook_dispatched':
        return <Webhook className="w-3 h-3 text-zinc-400" />;
      case 'comment_added':
        return <MessageSquare className="w-3 h-3 text-amber-400" />;
      case 'issue_created':
        return <CircleDot className="w-3 h-3 text-zinc-400" />;
      default:
        return <AlertCircle className="w-3 h-3 text-zinc-400" />;
    }
  };

  const formatRelativeTime = (iso: string) => {
    try {
      const diffSec = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
      if (diffSec < 60) return 'just now';
      if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m`;
      if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h`;
      return `${Math.floor(diffSec / 86400)}d`;
    } catch {
      return '';
    }
  };

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => {
          const next = !isOpen;
          setIsOpen(next);
          isOpenRef.current = next;
          if (next) {
            setUnreadCount(0);
            try {
              localStorage.setItem(LAST_SEEN_KEY, String(Date.now()));
            } catch {}
          }
        }}
        className="relative p-2 rounded-xl text-zinc-400 hover:text-zinc-200 hover:bg-white/[0.05] transition-colors cursor-pointer flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
        aria-label="Notifications"
        title="Notifications"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-white" />
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-[min(380px,calc(100vw-2rem))] bg-[#101012] border border-white/[0.08] rounded-2xl z-50 duration-150 text-left select-text overflow-hidden">
          {/* Fixed Header */}
          <div className="flex items-center justify-between px-5 py-3 border-b border-white/[0.06] bg-[#101012] sticky top-0 z-10">
            <div className="flex items-center gap-3">
              <span className="text-sm font-semibold text-white tracking-tight">
                Notifications
              </span>
              <span className="text-xs text-zinc-500">this browser only</span>
              {unreadCount > 0 && (
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
              )}
            </div>

            <div className="relative">
              <button
                onClick={() => setOptionsOpen(!optionsOpen)}
                className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                aria-label="Options"
              >
                <MoreVertical className="w-5 h-5" />
              </button>

              {optionsOpen && (
                <div className="absolute right-0 top-full mt-1 w-32 p-1 rounded-xl bg-[#101012] border border-white/[0.08] z-20">
                  <button
                    onClick={handleClearAll}
                    disabled={notifications.length === 0}
                    className="w-full text-left px-3.5 py-2.5 rounded-lg text-sm text-zinc-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer disabled:bg-zinc-800 disabled:text-zinc-400 disabled:hover:bg-zinc-800 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50"
                  >
                    Clear all
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Scrollable List */}
          <div className="max-h-[420px] overflow-y-auto py-2">
            {notifications.length === 0 ? (
              <div className="py-12 text-center text-sm text-zinc-500">
                No notifications
              </div>
            ) : (
              notifications.map((item) => (
                <div
                  key={item.id}
                  className="px-4 py-3.5 hover:bg-white/[0.03] transition flex items-start gap-3.5 border-b border-white/[0.02] last:border-0"
                >
                  <div className="w-6 h-6 rounded-lg bg-white/[0.04] border border-white/[0.06] flex items-center justify-center shrink-0 mt-0.5">
                    {getEventIcon(item.type)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-3">
                      <span className="text-sm font-medium text-zinc-200 leading-snug">
                        {item.title}
                      </span>
                      <span className="text-xs font-mono text-zinc-500 shrink-0 mt-0.5">
                        {formatRelativeTime(item.timestamp)}
                      </span>
                    </div>
                    <p className="text-[13px] text-zinc-400 leading-relaxed mt-0.5 line-clamp-2">
                      {item.description}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
