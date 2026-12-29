import {
  ApiResponse,
  PagedResponse,
  User,
  Workspace,
  WorkspaceMember,
  WorkspaceRole,
  Project,
  Issue,
  IssueStatus,
  IssuePriority,
  IssueType,
  Label,
  IssueComment,
  GitHubRepository,
  GitHubActivity,
} from '@/types';
import { mockStore } from './mock-store';
import {
  clearUserLocalData,
  preserveRealSession,
  restorePreservedSession,
  MOCK_DB_KEY,
  PRESERVED_SESSION_KEY,
} from './session-storage';
import { toast } from 'sonner';

export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8080').replace(/\/+$/, '');

/** Real-backend requests wait this long: free-tier hosts cold-start slowly. */
const REQUEST_TIMEOUT_MS = 60_000;
let backendWarmStarted = false;

/**
 * Fire-and-forget health ping so a sleeping free-tier backend starts
 * waking while the user reads the landing page or fills a form, instead
 * of only when they submit. No UI claim is made from this; real requests
 * still report waking/failure honestly.
 */
export function warmBackend(): void {
  if (typeof window === 'undefined' || backendWarmStarted) return;
  backendWarmStarted = true;
  fetch(`${API_BASE_URL}/api/health`, { method: 'GET', keepalive: true }).catch(() => {
    // Offline or still waking: the real request will surface it honestly.
  });
}

/** After this long, tell the user the server is probably waking up. */
const WAKING_NOTICE_MS = 6_000;

export class ApiError extends Error {
  status: number;
  errorCode: string;
  fieldErrors?: Record<string, string>;

  constructor(status: number, errorCode: string, message: string, fieldErrors?: Record<string, string>) {
    super(message);
    this.status = status;
    this.errorCode = errorCode;
    this.fieldErrors = fieldErrors;
  }
}

/*
 * Token storage: localStorage, deliberately for now. The backend issues
 * a bearer JWT and has no cookie/session infrastructure (no httpOnly
 * cookie, no CSRF handling, no server-side revocation), so moving the
 * token to a cookie from the frontend alone is not possible without
 * breaking auth. Residual risk, accepted until the backend grows cookie
 * sessions: any XSS on this origin can read the token, and logout only
 * clears it locally — the JWT stays valid server-side until it expires
 * (24h). Mitigations in place: no token is ever rendered, safe-url
 * checks on user-supplied links, and full localStorage clearing on
 * logout/account switch (clearSession below).
 */
export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('devflow_token');
}

export function setToken(token: string): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem('devflow_token', token);
}

export function clearToken(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem('devflow_token');
  localStorage.removeItem('devflow_user');
  clearApiCache();
}

/**
 * Clear every trace of a session: token, cached user, demo flag, parked
 * pre-demo session, notifications, custom views, per-project webhook
 * configs (secret URLs) and the demo mock DB. Only a theme preference
 * survives. Used on logout, account switch (real login/register) and
 * when the server says the session is invalid, so one user's local
 * residue never leaks to the next person on this browser.
 */
export function clearSession(): void {
  demoModeActive = false;
  if (typeof window !== 'undefined') {
    try {
      clearUserLocalData(localStorage);
    } catch {
      // Storage unavailable: still drop the in-memory cache below.
    }
  }
  clearApiCache();
}

let demoModeActive = false;

export function isDemoMode(): boolean {
  if (typeof window !== 'undefined') {
    return localStorage.getItem('devflow_demo_mode') === 'true' || demoModeActive;
  }
  return demoModeActive;
}

export function setDemoMode(active: boolean): void {
  demoModeActive = active;
  if (typeof window !== 'undefined') {
    if (active) {
      localStorage.setItem('devflow_demo_mode', 'true');
    } else {
      localStorage.removeItem('devflow_demo_mode');
    }
  }
}

export function enterDemoSandbox(
  options: { reset?: boolean } = {}
): { accessToken: string; user: User } {
  // Park any real session first: trying the demo must not log the user
  // out. It is restored by exitDemoSandbox.
  if (typeof window !== 'undefined') {
    try {
      preserveRealSession(localStorage);
    } catch {
      // Storage unavailable; demo still opens, nothing to preserve.
    }
  }
  const result = mockStore.initDemoSandbox(options.reset === true);
  setDemoMode(true);
  setToken(result.accessToken);
  if (typeof window !== 'undefined') {
    localStorage.setItem('devflow_user', JSON.stringify(result.user));
  }
  clearApiCache();
  return result;
}

/**
 * Leave the demo. Demo-only residue (notifications, custom views,
 * webhook configs) is cleared so it cannot leak into a real session;
 * the mock DB is kept so re-entering the demo keeps demo work. If a
 * real session was parked on entry it is restored and returned.
 */
export function exitDemoSandbox(): { restored: boolean; token: string | null; user: User | null } {
  setDemoMode(false);
  let restored: { token: string; user: string | null } | null = null;
  if (typeof window !== 'undefined') {
    try {
      clearUserLocalData(localStorage, { keep: [MOCK_DB_KEY, PRESERVED_SESSION_KEY] });
      restored = restorePreservedSession(localStorage);
    } catch {
      restored = null;
    }
  }
  clearApiCache();
  if (!restored) {
    return { restored: false, token: null, user: null };
  }
  let user: User | null = null;
  try {
    user = restored.user ? (JSON.parse(restored.user) as User) : null;
  } catch {
    user = null;
  }
  return { restored: true, token: restored.token, user };
}

// In-memory cache for repeat route transitions
interface CacheEntry {
  data: unknown;
  timestamp: number;
}
const apiCache = new Map<string, CacheEntry>();
// Short TTL: must stay well under the board's 15s auto-refresh so a
// refresh actually refetches. Mutations clear the whole cache anyway.
const CACHE_TTL_MS = 5 * 1000;

export function clearApiCache(): void {
  apiCache.clear();
}

export function invalidateCachePrefix(prefix: string): void {
  for (const key of apiCache.keys()) {
    if (key.startsWith(prefix) || prefix === '*') {
      apiCache.delete(key);
    }
  }
}

/** Demo sandbox only. Real mode never falls back to mock data. */
function handleDemoRequest<T>(endpoint: string, options: RequestInit = {}): T {
  const method = (options.method || 'GET').toUpperCase();
  let body: Record<string, unknown> = {};
  try {
    if (options.body && typeof options.body === 'string') {
      body = JSON.parse(options.body);
    }
  } catch {
    body = {};
  }

  // Clean query string from endpoint for routing
  const cleanEndpoint = endpoint.split('?')[0];

  // Auth & Profile. Demo mode has no accounts: login/register are refused
  // here so a demo flag can never silently turn into a fake real session.
  // (AuthContext clears the demo flag before a real login/register.)
  if (cleanEndpoint === '/api/auth/register' || cleanEndpoint === '/api/auth/login') {
    throw new ApiError(400, 'DEMO_MODE', 'You are in the demo sandbox. Exit the demo to sign in with a real account.');
  }
  if (cleanEndpoint === '/api/auth/logout') {
    return undefined as unknown as T;
  }
  if (cleanEndpoint === '/api/users/me/change-password') {
    // No real account or password exists in the demo; refuse honestly
    // instead of pretending a password was changed.
    throw new ApiError(
      400,
      'DEMO_MODE',
      'Password change is unavailable in the demo sandbox — there is no real account password. Exit the demo and sign in to change your password.'
    );
  }
  if (cleanEndpoint === '/api/users/me') {
    if (method === 'PATCH') {
      return mockStore.updateProfile(body as { fullName?: string; avatarUrl?: string | null }) as unknown as T;
    }
    return mockStore.getMe() as unknown as T;
  }

  // Workspaces
  if (cleanEndpoint === '/api/workspaces') {
    if (method === 'POST') {
      return mockStore.createWorkspace(body as unknown as { name: string; slug?: string; description?: string }) as unknown as T;
    }
    return mockStore.listWorkspaces() as unknown as T;
  }
  if (cleanEndpoint.startsWith('/api/workspaces/')) {
    const parts = cleanEndpoint.split('/');
    const wsId = parts[3];
    const sub = parts[4];
    const subId = parts[5];

    if (!sub) {
      if (method === 'DELETE') {
        mockStore.deleteWorkspace(wsId);
        return undefined as unknown as T;
      }
      if (method === 'PATCH') {
        return mockStore.updateWorkspace(wsId, body as { name?: string; description?: string }) as unknown as T;
      }
      return mockStore.getWorkspace(wsId) as unknown as T;
    }
    if (sub === 'transfer-ownership') {
      // Demo members are sample data; a fake transfer would teach the
      // wrong thing and vanish on reset. Refuse honestly.
      throw new ApiError(
        400,
        'DEMO_MODE',
        'Ownership transfer is unavailable in the demo sandbox. Exit the demo and sign in to transfer a real workspace.'
      );
    }
    if (sub === 'members') {
      if (subId) {
        if (method === 'PATCH') {
          return mockStore.updateMemberRole(wsId, subId, body.role as WorkspaceRole) as unknown as T;
        }
        if (method === 'DELETE') {
          mockStore.removeMember(wsId, subId);
          return undefined as unknown as T;
        }
      }
      if (method === 'POST') {
        return mockStore.addMember(wsId, (body.email as string) || 'member@devflow.io', (body.role as unknown as WorkspaceRole) || 'MEMBER') as unknown as T;
      }
      return mockStore.getWorkspaceMembers(wsId) as unknown as T;
    }
    if (sub === 'projects') {
      if (method === 'POST') {
        return mockStore.createProject(wsId, body as unknown as { name: string; key: string; description?: string }) as unknown as T;
      }
      return mockStore.listProjects(wsId) as unknown as T;
    }
  }

  // Projects
  if (cleanEndpoint.startsWith('/api/projects/')) {
    const parts = cleanEndpoint.split('/');
    const prjId = parts[3];
    const sub = parts[4];

    if (!sub) {
      if (method === 'DELETE') {
        mockStore.deleteProject(prjId);
        return undefined as unknown as T;
      }
      if (method === 'PATCH') {
        return mockStore.updateProject(prjId, body as { name?: string; description?: string }) as unknown as T;
      }
      return mockStore.getProject(prjId) as unknown as T;
    }
    if (sub === 'issues') {
      if (method === 'POST') {
        return mockStore.createIssue(prjId, body as unknown as {
          title: string;
          description?: string;
          issueType?: IssueType;
          priority?: IssuePriority;
          assigneeId?: string;
          labelIds?: string[];
          dueDate?: string;
        }) as unknown as T;
      }
      const q = new URLSearchParams(endpoint.split('?')[1] || '');
      const num = (k: string) => (q.get(k) === null ? undefined : Number(q.get(k)));
      return mockStore.listIssues(prjId, {
        status: (q.get('status') as IssueStatus) || undefined,
        priority: (q.get('priority') as IssuePriority) || undefined,
        priorities: q.get('priorities')
          ? (q.get('priorities')!.split(',').filter(Boolean) as IssuePriority[])
          : undefined,
        issueType: (q.get('issueType') as IssueType) || undefined,
        assigneeId: q.get('assigneeId') || undefined,
        labelId: q.get('labelId') || undefined,
        labelIds: q.get('labelIds') ? q.get('labelIds')!.split(',').filter(Boolean) : undefined,
        search: q.get('search') || undefined,
        page: num('page'),
        size: num('size'),
      }) as unknown as T;
    }
    if (sub === 'labels') {
      const labelId = parts[5];
      if (labelId && method === 'DELETE') {
        mockStore.deleteLabel(prjId, labelId);
        return undefined as unknown as T;
      }
      if (method === 'POST') {
        return mockStore.createLabel(prjId, body as unknown as { name: string; color?: string }) as unknown as T;
      }
      return mockStore.listLabels(prjId) as unknown as T;
    }
    if (sub === 'github') {
      const action = parts[5];
      if (action === 'sync' && method === 'POST') {
        return mockStore.syncGitHub(prjId) as unknown as T;
      }
      if (method === 'POST') {
        return mockStore.connectGitHub(
          prjId,
          body as unknown as { owner: string; name: string; webhookSecret?: string }
        ) as unknown as T;
      }
      if (method === 'DELETE') {
        mockStore.disconnectGitHub(prjId);
        return undefined as unknown as T;
      }
      return mockStore.getGitHubRepo(prjId) as unknown as T;
    }
  }

  // Issues
  if (cleanEndpoint.startsWith('/api/issues/')) {
    const parts = cleanEndpoint.split('/');
    if (parts[3] === 'key') {
      const issueKey = parts[4];
      return mockStore.getIssue(issueKey) as unknown as T;
    }

    const issueId = parts[3];
    const sub = parts[4];
    const subId = parts[5];

    if (!sub) {
      if (method === 'DELETE') {
        mockStore.deleteIssue(issueId);
        return undefined as unknown as T;
      }
      if (method === 'PATCH') {
        return mockStore.updateIssue(issueId, body as Record<string, unknown>) as unknown as T;
      }
      return mockStore.getIssue(issueId) as unknown as T;
    }
    if (sub === 'status' && method === 'PATCH') {
      return mockStore.changeIssueStatus(issueId, (body.status as unknown as IssueStatus) || 'TODO') as unknown as T;
    }
    if (sub === 'assign' && method === 'PATCH') {
      return mockStore.assignIssue(issueId, body.assigneeId as string | undefined) as unknown as T;
    }
    if (sub === 'labels' && subId) {
      if (method === 'POST') {
        return mockStore.attachLabel(issueId, subId) as unknown as T;
      }
      if (method === 'DELETE') {
        return mockStore.removeLabel(issueId, subId) as unknown as T;
      }
    }
    if (sub === 'comments') {
      if (method === 'POST') {
        return mockStore.createComment(issueId, (body.content as string) || '') as unknown as T;
      }
      return mockStore.listComments(issueId) as unknown as T;
    }
    if (sub === 'github-activity') {
      return mockStore.getGitHubActivities(issueId) as unknown as T;
    }
  }

  // Comments direct modification
  if (cleanEndpoint.startsWith('/api/comments/')) {
    const parts = cleanEndpoint.split('/');
    const commentId = parts[3];
    if (method === 'PATCH') {
      return mockStore.updateComment(commentId, (body.content as string) || '') as unknown as T;
    }
    if (method === 'DELETE') {
      mockStore.deleteComment(commentId);
      return undefined as unknown as T;
    }
  }

  // Unknown demo endpoint: fail honestly instead of returning [] and
  // letting the caller render fake-empty data as if it were real.
  throw new ApiError(
    404,
    'DEMO_NOT_IMPLEMENTED',
    `The demo sandbox does not implement ${method} ${cleanEndpoint}.`
  );
}

async function request<T>(endpoint: string, options: RequestInit = {}): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();

  // Demo sandbox (explicitly entered via "Try the demo sandbox") is the
  // only path to mock data. Real mode always talks to the real API.
  if (isDemoMode()) {
    return handleDemoRequest<T>(endpoint, options);
  }

  const token = getToken();
  const cacheKey = `${method}:${endpoint}:${token || 'anon'}`;

  // Serve GET requests instantly from memory cache if fresh
  if (method === 'GET' && !options.headers) {
    const cached = apiCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      return cached.data as T;
    }
  }

  const headers = new Headers(options.headers || {});

  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;

  // 60s timeout: the free-tier backend cold-starts slower than a few
  // seconds. After 6s, tell the user it is probably waking up instead of
  // failing (or worse, silently swapping in demo data).
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS);
  const wakingId = setTimeout(() => {
    toast.info('Server is waking up…', {
      id: 'devflow-api-waking',
      description: 'Free-tier hosting can take up to a minute on the first request. Still trying — nothing has been saved yet.',
      duration: REQUEST_TIMEOUT_MS,
    });
  }, WAKING_NOTICE_MS);
  const settle = () => {
    clearTimeout(timeoutId);
    clearTimeout(wakingId);
    toast.dismiss('devflow-api-waking');
  };

  try {
    const response = await fetch(url, {
      ...options,
      headers,
      signal: options.signal || controller.signal,
    });
    settle();

    const isJson = response.headers.get('content-type')?.includes('application/json');
    const body = isJson ? await response.json() : null;

    if (!response.ok) {
      const status = response.status;
      const errorCode = body?.error || 'UNKNOWN_ERROR';
      const message = body?.message || response.statusText || 'An unexpected error occurred';
      const fieldErrors = body?.fieldErrors;

      // A 401 from change-password means the current password was
      // wrong, not that the session expired: surface it in the form
      // instead of clearing the session and bouncing to /login.
      if (
        status === 401 &&
        endpoint !== '/api/users/me/change-password' &&
        typeof window !== 'undefined'
      ) {
        const path = window.location.pathname;
        const onProtected = ['/dashboard', '/workspaces', '/projects', '/issues', '/settings'].some(
          (p) => path === p || path.startsWith(`${p}/`)
        );
        if (onProtected) {
          clearSession();
          window.location.href = '/login';
        }
      }

      throw new ApiError(status, errorCode, message, fieldErrors);
    }

    let resultData: T;
    if (body && typeof body === 'object' && 'data' in body) {
      resultData = (body as ApiResponse<T>).data;
    } else {
      resultData = body as T;
    }

    // Cache successful GET responses
    if (method === 'GET') {
      apiCache.set(cacheKey, { data: resultData, timestamp: Date.now() });
    } else {
      // Any mutation invalidates every cached GET (profile saves included),
      // so the next read can never serve pre-save data.
      clearApiCache();
    }

    return resultData;
  } catch (networkError: unknown) {
    settle();
    if (networkError instanceof ApiError) {
      throw networkError;
    }
    // Honest failure. No mock fallback, no stale cache pretending to be
    // fresh: the caller shows an error and the user can retry.
    if (timedOut) {
      throw new ApiError(
        0,
        'TIMEOUT',
        'The server did not respond within 60 seconds — it may still be waking up. Nothing was saved. Please retry.'
      );
    }
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Could not reach the server. Nothing was saved. Check your connection and retry.'
    );
  }
}

export const api = {
  auth: {
    register: (data: { email: string; password: string; fullName: string }) =>
      request<{ message: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    login: (data: { email: string; password: string }) =>
      request<{ accessToken: string; tokenType: string; user: User }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    logout: () =>
      request<void>('/api/auth/logout', { method: 'POST' }),
    getMe: () =>
      request<User>('/api/users/me'),
    updateProfile: (data: { fullName?: string; avatarUrl?: string | null }) =>
      request<User>('/api/users/me', {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    // Response body is not relied on; success is the resolved promise,
    // failure is an ApiError carrying the server's message/fieldErrors.
    changePassword: (data: { currentPassword: string; newPassword: string }) =>
      request<unknown>('/api/users/me/change-password', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  },

  workspaces: {
    list: () =>
      request<Workspace[]>('/api/workspaces'),
    get: (id: string) =>
      request<Workspace>(`/api/workspaces/${id}`),
    create: (data: { name: string; slug?: string; description?: string }) =>
      request<Workspace>('/api/workspaces', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: string, data: { name: string; description?: string }) =>
      request<Workspace>(`/api/workspaces/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    delete: (id: string) =>
      request<void>(`/api/workspaces/${id}`, { method: 'DELETE' }),
    getMembers: (id: string) =>
      request<WorkspaceMember[]>(`/api/workspaces/${id}/members`),
    addMember: (id: string, data: { email: string; role: WorkspaceRole }) =>
      request<{ message: string }>(`/api/workspaces/${id}/members`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    updateMemberRole: (id: string, userId: string, data: { role: WorkspaceRole }) =>
      request<WorkspaceMember>(`/api/workspaces/${id}/members/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    removeMember: (id: string, userId: string) =>
      request<void>(`/api/workspaces/${id}/members/${userId}`, { method: 'DELETE' }),
    // Response body is not relied on; the caller refetches the
    // workspace and member list to show the resulting roles.
    transferOwnership: (id: string, data: { userId: string }) =>
      request<unknown>(`/api/workspaces/${id}/transfer-ownership`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  },

  projects: {
    list: (workspaceId: string) =>
      request<Project[]>(`/api/workspaces/${workspaceId}/projects`),
    get: (id: string) =>
      request<Project>(`/api/projects/${id}`),
    create: (workspaceId: string, data: { name: string; key: string; description?: string }) =>
      request<Project>(`/api/workspaces/${workspaceId}/projects`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: string, data: { name: string; description?: string }) =>
      request<Project>(`/api/projects/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    delete: (id: string) =>
      request<void>(`/api/projects/${id}`, { method: 'DELETE' }),
  },

  issues: {
    list: (
      projectId: string,
      params?: {
        status?: IssueStatus;
        priority?: IssuePriority;
        priorities?: IssuePriority[];
        issueType?: IssueType;
        assigneeId?: string;
        labelId?: string;
        labelIds?: string[];
        search?: string;
        page?: number;
        size?: number;
        sort?: string;
      }
    ) => {
      const query = new URLSearchParams();
      if (params) {
        if (params.status) query.set('status', params.status);
        if (params.priority) query.set('priority', params.priority);
        if (params.priorities?.length) query.set('priorities', params.priorities.join(','));
        if (params.issueType) query.set('issueType', params.issueType);
        if (params.assigneeId) query.set('assigneeId', params.assigneeId);
        if (params.labelId) query.set('labelId', params.labelId);
        if (params.labelIds?.length) query.set('labelIds', params.labelIds.join(','));
        if (params.search) query.set('search', params.search);
        if (params.page !== undefined) query.set('page', params.page.toString());
        if (params.size !== undefined) query.set('size', params.size.toString());
        if (params.sort) query.set('sort', params.sort);
      }
      const qs = query.toString();
      return request<PagedResponse<Issue>>(`/api/projects/${projectId}/issues${qs ? `?${qs}` : ''}`);
    },
    get: (id: string) =>
      request<Issue>(`/api/issues/${id}`),
    getByKey: (key: string) =>
      request<Issue>(`/api/issues/key/${key}`),
    create: (
      projectId: string,
      data: {
        title: string;
        description?: string;
        issueType?: IssueType;
        priority?: IssuePriority;
        assigneeId?: string;
        labelIds?: string[];
        dueDate?: string;
      }
    ) =>
      request<Issue>(`/api/projects/${projectId}/issues`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (
      id: string,
      data: {
        title?: string;
        description?: string;
        status?: IssueStatus;
        priority?: IssuePriority;
        issueType?: IssueType;
        assigneeId?: string;
        unassign?: boolean;
        labelIds?: string[];
        // null + clearDueDate clears the date (mock honours null; the
        // backend needs the explicit flag since null alone = no change).
        dueDate?: string | null;
        clearDueDate?: boolean;
      }
    ) =>
      request<Issue>(`/api/issues/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    changeStatus: (id: string, status: IssueStatus) =>
      request<Issue>(`/api/issues/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }),
    assign: (id: string, assigneeId?: string) =>
      request<Issue>(`/api/issues/${id}/assign`, {
        method: 'PATCH',
        body: JSON.stringify({ assigneeId }),
      }),
    delete: (id: string) =>
      request<void>(`/api/issues/${id}`, { method: 'DELETE' }),
    attachLabel: (issueId: string, labelId: string) =>
      request<Issue>(`/api/issues/${issueId}/labels/${labelId}`, { method: 'POST' }),
    removeLabel: (issueId: string, labelId: string) =>
      request<Issue>(`/api/issues/${issueId}/labels/${labelId}`, { method: 'DELETE' }),
  },

  labels: {
    list: (projectId: string) =>
      request<Label[]>(`/api/projects/${projectId}/labels`),
    create: (projectId: string, data: { name: string; color?: string; description?: string }) =>
      request<Label>(`/api/projects/${projectId}/labels`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    delete: (projectId: string, labelId: string) =>
      request<void>(`/api/projects/${projectId}/labels/${labelId}`, { method: 'DELETE' }),
  },

  comments: {
    list: (issueId: string) =>
      request<IssueComment[]>(`/api/issues/${issueId}/comments`),
    create: (issueId: string, data: { content: string }) =>
      request<IssueComment>(`/api/issues/${issueId}/comments`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    update: (id: string, data: { content: string }) =>
      request<IssueComment>(`/api/comments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    delete: (id: string) =>
      request<void>(`/api/comments/${id}`, { method: 'DELETE' }),
  },

  github: {
    getRepo: (projectId: string) =>
      request<GitHubRepository | null>(`/api/projects/${projectId}/github`),
    connect: (projectId: string, data: { owner: string; name: string; webhookSecret?: string }) =>
      request<GitHubRepository>(`/api/projects/${projectId}/github`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    disconnect: (projectId: string) =>
      request<void>(`/api/projects/${projectId}/github`, { method: 'DELETE' }),
    sync: (projectId: string) =>
      request<{ newlyLinkedCommits: number }>(`/api/projects/${projectId}/github/sync`, { method: 'POST' }),
    getActivities: (issueId: string) =>
      request<GitHubActivity[]>(`/api/issues/${issueId}/github-activity`),
  },
};
