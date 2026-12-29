'use client';

import { useEffect, useCallback } from 'react';
import { IssuePriority } from '@/types';

interface KeyboardShortcutOptions {
  onNewIssue?: () => void;
  onNextIssue?: () => void;
  onPrevIssue?: () => void;
  onToggleSelect?: () => void;
  onAssignMe?: () => void;
  onSetPriority?: (priority: IssuePriority) => void;
  onDeleteIssue?: () => void;
  onToggleShortcuts?: () => void;
  enabled?: boolean;
}

export function useKeyboardShortcuts({
  onNewIssue,
  onNextIssue,
  onPrevIssue,
  onToggleSelect,
  onAssignMe,
  onSetPriority,
  onDeleteIssue,
  onToggleShortcuts,
  enabled = true,
}: KeyboardShortcutOptions) {
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!enabled) return;

      // Ignore when typing inside input elements or contenteditable
      const target = e.target as HTMLElement | null;
      if (target) {
        const tagName = target.tagName;
        if (
          tagName === 'INPUT' ||
          tagName === 'TEXTAREA' ||
          tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest('[role="dialog"]') !== null && !(target.closest('#shortcuts-modal-trigger'))
        ) {
          // Allow Escape to dismiss inside dialogs
          return;
        }
      }

      // Modifier key safety (allow Cmd+K to pass through to cmdk palette)
      if (e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }

      const key = e.key;

      // 1. Toggle Shortcuts Modal: '?' (Shift + /)
      if (key === '?') {
        e.preventDefault();
        onToggleShortcuts?.();
        return;
      }

      // Only intercept keys this screen actually handles, so e.g. Space
      // still scrolls on the board (no assign handler there).
      const run = (handler?: () => void) => {
        if (!handler) return false;
        e.preventDefault();
        handler();
        return true;
      };

      if (key === 'c' || key === 'C') return void run(onNewIssue);
      if (key === 'j' || key === 'J' || key === 'ArrowDown') return void run(onNextIssue);
      if (key === 'k' || key === 'K' || key === 'ArrowUp') return void run(onPrevIssue);
      if (key === 'x' || key === 'X') return void run(onToggleSelect);
      if (key === ' ') return void run(onAssignMe);
      if (key === '1') return void run(onSetPriority && (() => onSetPriority('LOW')));
      if (key === '2') return void run(onSetPriority && (() => onSetPriority('MEDIUM')));
      if (key === '3') return void run(onSetPriority && (() => onSetPriority('HIGH')));
      if (key === '4') return void run(onSetPriority && (() => onSetPriority('CRITICAL')));
      if (key === 'Backspace' || key === 'Delete') return void run(onDeleteIssue);
    },
    [
      enabled,
      onNewIssue,
      onNextIssue,
      onPrevIssue,
      onToggleSelect,
      onAssignMe,
      onSetPriority,
      onDeleteIssue,
      onToggleShortcuts,
    ]
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);
}
