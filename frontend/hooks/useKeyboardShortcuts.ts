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

/**
 * Single-key shortcuts, guarded:
 * - Never while typing (input/textarea/select/contenteditable/ARIA
 *   textbox/searchbox/combobox), composing (IME), or key-repeat.
 * - Never while any dialog/modal is open, or focus is in a menu/listbox.
 * - Mutating actions (assign, set priority, delete) need Shift as a
 *   modifier: Shift+Space, Shift+1..4, Shift+Delete. A bare Space/1/Delete
 *   (and Backspace, which is never bound) cannot change or delete data.
 *   Delete handlers must still confirm before deleting.
 * - Space/Enter on a focused button/link keeps its native behaviour.
 */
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
      if (!enabled || e.defaultPrevented || e.repeat || e.isComposing) return;

      const target = e.target as HTMLElement | null;
      if (target) {
        const tagName = target.tagName;
        if (
          tagName === 'INPUT' ||
          tagName === 'TEXTAREA' ||
          tagName === 'SELECT' ||
          target.isContentEditable ||
          target.closest(
            '[role="textbox"], [role="searchbox"], [role="combobox"], [role="menu"], [role="listbox"]',
          )
        ) {
          return;
        }
      }
      // A dialog anywhere on screen owns the keyboard (Escape is handled
      // by the dialog itself); shortcuts must not fire behind it.
      if (document.querySelector('[role="dialog"], [aria-modal="true"]')) return;

      // Cmd/Ctrl/Alt combos belong to the browser / command palette.
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key;
      const run = (handler?: () => void) => {
        if (!handler) return false;
        e.preventDefault();
        handler();
        return true;
      };

      // Toggle Shortcuts Modal: '?' (Shift + /)
      if (key === '?') return void run(onToggleShortcuts);

      // Mutating shortcuts: Shift is required, and never steal Space
      // from a focused button/link/checkbox.
      if (e.shiftKey) {
        const onInteractive = target?.closest(
          'button, a, [role="button"], [role="checkbox"], [role="link"], summary',
        );
        if (key === ' ' && !onInteractive) return void run(onAssignMe);
        if (key === 'Delete') return void run(onDeleteIssue);
        // e.code keeps Shift+1..4 stable across layouts (key becomes !@#$).
        const digit = /^Digit([1-4])$/.exec(e.code)?.[1];
        if (digit && onSetPriority) {
          const priority = (['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as IssuePriority[])[
            Number(digit) - 1
          ];
          return void run(() => onSetPriority(priority));
        }
        if (key.startsWith('Arrow')) return; // Shift+Arrow selects text
        // Shifted letters fall through to the plain-letter handlers below
        // (C/J/K/X typed with Shift or CapsLock still work).
      }

      // Bare Space / digits / Delete / Backspace never mutate anything.
      if (key === ' ' || key === 'Delete' || key === 'Backspace' || /^[1-4]$/.test(key)) {
        return;
      }

      // Only intercept keys this screen actually handles, so e.g. arrows
      // still scroll where there is no navigation handler.
      if (key === 'c' || key === 'C') return void run(onNewIssue);
      if (key === 'j' || key === 'J' || key === 'ArrowDown') return void run(onNextIssue);
      if (key === 'k' || key === 'K' || key === 'ArrowUp') return void run(onPrevIssue);
      if (key === 'x' || key === 'X') return void run(onToggleSelect);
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
