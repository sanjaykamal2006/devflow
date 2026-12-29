/**
 * Browser-storage hygiene for sessions.
 *
 * Everything DevFlow keeps in localStorage is namespaced `devflow_*`:
 * the auth token/user, demo flag and mock DB, notifications, custom
 * views, and per-project outgoing-webhook configs (whose URLs are
 * secrets). On logout or account switch all of it must go, or the next
 * person on this browser inherits the previous user's residue. Only a
 * theme preference (if one is ever stored) is allowed to survive.
 *
 * Entering the demo must not destroy a real session: the real token/user
 * are parked under a separate key and restored on exit. The parked copy
 * is still just localStorage, so it carries the same residual risk as
 * the token itself (see the note in lib/api.ts) — it is cleared on
 * logout, on real login/register, and when restored.
 */

export const TOKEN_KEY = 'devflow_token';
export const USER_KEY = 'devflow_user';
export const DEMO_MODE_KEY = 'devflow_demo_mode';
export const PRESERVED_SESSION_KEY = 'devflow_preserved_session';
export const MOCK_DB_KEY = 'devflow_mock_db_v3';

/** Keys that may survive a session clear. Theme only. */
const SURVIVOR_KEYS = new Set(['theme', 'devflow_theme']);

/** Minimal Storage surface so this is unit-testable outside a browser. */
export interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface PreservedSession {
  token: string;
  user: string | null;
}

/**
 * Remove every `devflow_*` key except theme and any explicitly kept keys.
 * Collect first, then delete: removing while iterating shifts indices.
 */
export function clearUserLocalData(
  storage: StorageLike,
  options: { keep?: string[] } = {}
): void {
  const keep = new Set(options.keep ?? []);
  const doomed: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key) continue;
    if (SURVIVOR_KEYS.has(key) || keep.has(key)) continue;
    if (key.startsWith('devflow_')) doomed.push(key);
  }
  for (const key of doomed) storage.removeItem(key);
}

/**
 * Park the current real session before entering the demo. No-op when
 * there is no real token, or when already in demo mode (so re-entering
 * the demo can never overwrite the parked real session with demo data).
 * Returns true when a session was parked.
 */
export function preserveRealSession(storage: StorageLike): boolean {
  if (storage.getItem(DEMO_MODE_KEY) === 'true') return false;
  const token = storage.getItem(TOKEN_KEY);
  if (!token) return false;
  const preserved: PreservedSession = { token, user: storage.getItem(USER_KEY) };
  storage.setItem(PRESERVED_SESSION_KEY, JSON.stringify(preserved));
  return true;
}

/**
 * Restore a parked real session (on demo exit) and remove the parked
 * copy. Returns the restored session, or null when there was none or it
 * was unreadable.
 */
export function restorePreservedSession(storage: StorageLike): PreservedSession | null {
  const raw = storage.getItem(PRESERVED_SESSION_KEY);
  storage.removeItem(PRESERVED_SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PreservedSession>;
    if (!parsed.token || typeof parsed.token !== 'string') return null;
    storage.setItem(TOKEN_KEY, parsed.token);
    if (parsed.user) {
      storage.setItem(USER_KEY, parsed.user);
    } else {
      storage.removeItem(USER_KEY);
    }
    return { token: parsed.token, user: parsed.user ?? null };
  } catch {
    return null;
  }
}
