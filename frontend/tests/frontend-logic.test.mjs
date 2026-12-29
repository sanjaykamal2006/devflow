// Lightweight frontend tests: node:test only, no new dependencies.
// Imports the .ts sources directly (Node >= 22.18 strips types), so the
// modules under test must stay free of bundler-only imports: safe-url,
// session-storage and password-change import nothing, mock-store types only.
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { safeExternalUrl, safeAvatarUrl } from '../lib/safe-url.ts';
import {
  clearUserLocalData,
  preserveRealSession,
  restorePreservedSession,
} from '../lib/session-storage.ts';
import { validatePasswordChange } from '../lib/password-change.ts';

// --- safe-url -----------------------------------------------------------

test('safeExternalUrl allows http(s) and rejects dangerous schemes', () => {
  assert.equal(safeExternalUrl('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.equal(safeExternalUrl('http://example.com'), 'http://example.com/');
  assert.equal(safeExternalUrl('javascript:alert(1)'), null);
  assert.equal(safeExternalUrl('data:text/html,<script>1</script>'), null);
  assert.equal(safeExternalUrl('vbscript:msgbox'), null);
  assert.equal(safeExternalUrl('//evil.example.com'), null);
  assert.equal(safeExternalUrl('not a url'), null);
  assert.equal(safeExternalUrl(''), null);
  assert.equal(safeExternalUrl(null), null);
  assert.equal(safeExternalUrl(undefined), null);
});

test('safeExternalUrl mailto only when opted in; avatars never mailto', () => {
  assert.equal(safeExternalUrl('mailto:a@example.com'), null);
  assert.equal(
    safeExternalUrl('mailto:a@example.com', { allowMailto: true }),
    'mailto:a@example.com'
  );
  assert.equal(safeAvatarUrl('mailto:a@example.com'), null);
  assert.equal(safeAvatarUrl('https://cdn.example.com/x.png'), 'https://cdn.example.com/x.png');
});

// --- session-storage ----------------------------------------------------

function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('clearUserLocalData wipes residue but keeps theme and non-devflow keys', () => {
  const storage = fakeStorage({
    devflow_token: 't',
    devflow_user: '{}',
    devflow_demo_mode: 'true',
    devflow_preserved_session: '{}',
    devflow_notifications: '[]',
    devflow_notifications_last_seen: '1',
    devflow_custom_views: '[]',
    devflow_webhook_prj1: '{"url":"https://hooks.example.com/secret"}',
    devflow_mock_db_v3: '{}',
    devflow_theme: 'dark',
    theme: 'dark',
    other_app_key: 'keep',
  });
  clearUserLocalData(storage);
  assert.deepEqual([...storage.map.keys()].sort(), ['devflow_theme', 'other_app_key', 'theme']);
});

test('clearUserLocalData keep-list spares mock DB and parked session', () => {
  const storage = fakeStorage({
    devflow_token: 'demo',
    devflow_notifications: '[]',
    devflow_mock_db_v3: '{}',
    devflow_preserved_session: '{}',
  });
  clearUserLocalData(storage, {
    keep: ['devflow_mock_db_v3', 'devflow_preserved_session'],
  });
  assert.deepEqual(
    [...storage.map.keys()].sort(),
    ['devflow_mock_db_v3', 'devflow_preserved_session']
  );
});

test('demo entry parks real session and exit restores it exactly', () => {
  const storage = fakeStorage({
    devflow_token: 'real-jwt',
    devflow_user: '{"id":"u1"}',
  });
  assert.equal(preserveRealSession(storage), true);
  // Simulate demo overwriting token/user.
  storage.setItem('devflow_token', 'demo-guest-token');
  storage.setItem('devflow_user', '{"id":"demo-user"}');
  storage.setItem('devflow_demo_mode', 'true');
  // Re-entering demo must not overwrite the parked real session.
  assert.equal(preserveRealSession(storage), false);

  const restored = restorePreservedSession(storage);
  assert.equal(restored.token, 'real-jwt');
  assert.equal(storage.getItem('devflow_token'), 'real-jwt');
  assert.equal(storage.getItem('devflow_user'), '{"id":"u1"}');
  assert.equal(storage.getItem('devflow_preserved_session'), null);
  assert.equal(restorePreservedSession(storage), null);
});

test('preserveRealSession is a no-op without a real token', () => {
  const storage = fakeStorage({});
  assert.equal(preserveRealSession(storage), false);
  assert.equal(storage.length, 0);
});

// --- mock-store ---------------------------------------------------------

// mock-store reads window/localStorage; provide both before importing.
const backing = fakeStorage({});
globalThis.window = globalThis;
globalThis.localStorage = backing;
const { mockStore } = await import('../lib/mock-store.ts');

test('mock demo: delete-all then re-enter does not reseed; explicit reset does', () => {
  const first = mockStore.initDemoSandbox();
  assert.equal(first.user.id, 'demo-user');
  const workspaces = mockStore.listWorkspaces();
  assert.ok(workspaces.length > 0);
  for (const ws of workspaces) mockStore.deleteWorkspace(ws.id);
  assert.deepEqual(mockStore.listWorkspaces(), []);

  // Re-entry keeps the emptied sandbox.
  mockStore.initDemoSandbox();
  assert.deepEqual(mockStore.listWorkspaces(), []);

  // Explicit reset reseeds.
  mockStore.initDemoSandbox(true);
  assert.ok(mockStore.listWorkspaces().length > 0);
});

test('mock store: bogus IDs fail honestly instead of silent success/[]', () => {
  mockStore.initDemoSandbox(true);
  assert.throws(() => mockStore.deleteWorkspace('nope'), /not found/);
  assert.throws(() => mockStore.deleteProject('nope'), /not found/);
  assert.throws(() => mockStore.deleteIssue('nope'), /not found/);
  assert.throws(() => mockStore.deleteComment('nope'), /not found/);
  assert.throws(() => mockStore.listProjects('nope'), /not found/);
  assert.throws(() => mockStore.listIssues('nope'), /not found/);
  assert.throws(() => mockStore.listLabels('nope'), /not found/);
  assert.throws(() => mockStore.listComments('nope'), /not found/);
  assert.throws(() => mockStore.createLabel('nope', { name: 'x' }), /not found/);
  assert.throws(() => mockStore.createComment('nope', 'hi'), /not found/);
  assert.throws(() => mockStore.addMember('nope', 'a@example.com', 'MEMBER'), /not found/);
  assert.throws(() => mockStore.getGitHubRepo('nope'), /not found/);
  assert.throws(() => mockStore.disconnectGitHub('nope'), /not found/);
  const [ws] = mockStore.listWorkspaces();
  const [project] = mockStore.listProjects(ws.id);
  assert.throws(() => mockStore.deleteLabel(project.id, 'nope'), /not found/);
  // Real project with no repo connected is null, not an error.
  const unconnected = mockStore
    .listProjects(ws.id)
    .find((p) => mockStore.getGitHubRepo(p.id) === null);
  assert.ok(unconnected);
  assert.throws(() => mockStore.disconnectGitHub(unconnected.id), /No GitHub/);
});

// --- password-change validation ----------------------------------------

test('validatePasswordChange rejects empty/short/same/mismatched, accepts valid', () => {
  assert.match(validatePasswordChange('', 'newpassword1', 'newpassword1'), /current/);
  assert.match(validatePasswordChange('oldpassword1', 'short', 'short'), /at least 8/);
  assert.match(
    validatePasswordChange('samepassword1', 'samepassword1', 'samepassword1'),
    /different/
  );
  assert.match(validatePasswordChange('oldpassword1', 'newpassword1', 'newpassword2'), /match/);
  assert.equal(validatePasswordChange('oldpassword1', 'newpassword1', 'newpassword1'), null);
});
