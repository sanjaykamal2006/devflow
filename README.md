<p align="center"><img src="frontend/public/icon.svg" width="96" alt="DevFlow logo" /></p>

# DevFlow

> **A small issue tracker for solo developers and small teams** — workspaces, projects, a Kanban board and list view, and one-way GitHub automation. Built while shipping another app alone and losing track of its bugs.

[![DevFlow CI](https://github.com/sanjaykamal2006/devflow/actions/workflows/ci.yml/badge.svg)](https://github.com/sanjaykamal2006/devflow/actions)
[![Java 21](https://img.shields.io/badge/Java-21-ED8B00?style=flat&logo=openjdk&logoColor=white)](https://openjdk.org/projects/jdk/21/)
[![Spring Boot 3.3](https://img.shields.io/badge/Spring%20Boot-3.3.13-6DB33F?style=flat&logo=springboot&logoColor=white)](https://spring.io/projects/spring-boot)
[![Next.js 15](https://img.shields.io/badge/Next.js-15.5.31-000000?style=flat&logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.0-3178C6?style=flat&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![PostgreSQL 16](https://img.shields.io/badge/PostgreSQL-16-4169E1?style=flat&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3.4-06B6D4?style=flat&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Docker](https://img.shields.io/badge/Docker-Enabled-2496ED?style=flat&logo=docker&logoColor=white)](https://www.docker.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Live: [devflow.devs.li](https://devflow.devs.li)** — the sandbox needs no account; its demo data stays in your browser (see [Limitations](#limitations-read-this-before-relying-on-it)).

---

## What it does

- **Workspaces → projects → issues.** Users belong to workspaces with a role (`OWNER`, `ADMIN`, `MEMBER`). A new account can create its own workspace from the UI, and an owner/admin can add an existing account by email from the dashboard Team section (Invite member; no invite email is sent — the person must already have an account), and the owner can transfer ownership to another member from the workspace's Members tab. The backend checks workspace membership in the service layer on workspace/project/issue/comment/label requests, including that labels belong to the project they are attached to.
- **Human-readable issue keys** like `DEV-1`, `DEV-2`, generated sequentially per project with a pessimistic row lock (see below).
- **Board and list views** of the same issues, with search and filters. Issue statuses are exactly `TODO`, `IN_PROGRESS`, `IN_REVIEW`, `DONE`. Priorities are `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`. Types are `TASK`, `BUG`, `FEATURE`.
- **Flat comments** on issues (Markdown-rendered), color-coded labels, and assignees. There is no general activity log in real mode; the only activity recorded is GitHub commit/PR activity linked to an issue (see below).
- **Keyboard shortcuts** in the issue views: `J`/`K` move, `C` creates, `X` toggles selection, `Ctrl/Cmd+K` opens the command menu.
- **One-way GitHub automation.** Connect a repository to a project and DevFlow reads recent commits from GitHub and receives GitHub webhooks. A commit or merged PR referencing `fixes DEV-1` / `closes DEV-1` / `resolves DEV-1` moves that issue to `DONE` and records the activity. DevFlow never writes back to GitHub — it does not create or update GitHub issues, PRs, or comments. This is inbound only.
- **Auth** with email + password (BCrypt-hashed), JWT bearer tokens, and rate limiting on the auth and webhook endpoints. Signed-in users can change their password in Settings (current password required); there is still no password-reset email (see Limitations).
- **A separate demo sandbox.** Demo mode is explicit and local: it runs on sample data in your browser and never pretends to be a real account. If the real backend is unreachable, real login/save actions fail with an error instead of silently falling back to demo data.
- **Workspace/project management in the UI.** Owners/admins can rename a workspace and edit its description, and edit a project's name/description (the project key cannot change, so issue keys stay valid) or permanently delete a project. Any member can archive a project, but archiving is **browser-local only** — there is no archived field in the API, so it hides the project in that browser, teammates still see it, and signing out clears the mark.
- **Data export, help, privacy, terms.** Settings can download a JSON export (profile, workspaces/members, projects, issues, comments, labels; never the password or session token) assembled in the browser from the existing read APIs — there is no export endpoint and no import. The app also has `/help` (getting-started checklist + FAQ), `/privacy`, `/terms`, and a custom 404 page, linked from the landing footer.

## Limitations (read this before relying on it)

DevFlow is a personal project running on free tiers. Honest constraints:

- **Cold starts.** The hosted backend runs on Render's free tier and sleeps when idle; the first request after a while can take tens of seconds while it wakes. The frontend waits and surfaces errors rather than faking success, but it will feel slow.
- **Demo data is local-only.** Sandbox data lives in your browser, is not shared with anyone, and is lost when browser storage is cleared or the sandbox is reset. It is for trying the UI, not for tracking real work.
- **No email verification and no password reset flow.** Registration does not verify that you own the email address, and there is no reset email or token: the "Forgot password?" link only shows a notice that reset is unavailable. Signed-in users can change their password in Settings by entering the current one, but if you forget your password and are signed out everywhere there is no self-service recovery — only someone with direct database access could reset the stored hash. Register with an email you control (check for typos) and a password you will remember.
- **No token revocation.** JWTs are valid until they expire (24h by default). Logout discards the token on the client, and changing your password does not revoke tokens that were already issued; there is no server-side denylist or refresh-token rotation.
- **Coarse permissions.** Any workspace `MEMBER` can create and edit issues and comments; role restrictions mainly guard destructive/admin actions (deleting issues/projects, managing members, connecting GitHub). There is no per-project or per-issue ACL.
- **No real-time collaboration.** Other people's changes appear on refresh/reload, not live. There are no WebSockets.
- **GitHub integration is one-way** (inbound webhooks + reading commits), as described above.
- **GitHub ownership is not proven.** Connecting a repo verifies via the GitHub API that it exists and is public (private/nonexistent repos are rejected, and nothing is saved if GitHub is unreachable), but DevFlow has no GitHub OAuth/App install, so it cannot prove the connecting admin owns that repo. A workspace admin could connect someone else's public repo; webhook deliveries still require the per-repo secret configured in that repo's GitHub settings, and the server token is never lent to an unverified repo. Treat connect as "link a public repo", not proof of ownership.
- **Register / add-member responses are deliberately generic.** `POST /api/auth/register` returns the same 201 + message whether the email is new or already registered, with no token — clients must call `/login` next. `POST /api/workspaces/{id}/members` likewise returns the same 201 whether the email was added, was already a member, or has no account; refresh the member list to see the result. (Frontend expectation: do not read a token/user/member object from either response.)
- **Caching is off by default.** Redis support is optional and disabled unless configured (`CACHE_TYPE=redis` plus `REDIS_*`); the default deployment serves everything from PostgreSQL. No performance claim is made for the optional cache.
- **Schema management is Hibernate `ddl-auto`**, not versioned migrations (no Flyway/Liquibase yet). Back up the database before upgrading.
- **Free-tier hosting limits** (Render/Vercel/Neon-style plans) cap CPU, memory, connections, and uptime. This is not a high-availability deployment.
- **Archiving is not a server feature.** There is no `archived` field on projects; the UI's archive mark lives in browser local storage, hides the project only in that browser, and is cleared on sign-out. Deleting a project/workspace is the only server-side removal, and it is permanent with no undo.
- **No self-service account deletion and no import.** Owners can delete workspaces and owners/admins can delete projects/issues in the app, and Settings offers a JSON export, but deleting your account itself is a manual request (see `/privacy`) and exported JSON cannot be imported back.

---

## System architecture

```mermaid
flowchart TD
    subgraph Client ["Client (Next.js 15 / TypeScript)"]
        UI["Web App (App Router, Tailwind CSS, Lucide Icons)"]
        API["API client (browser fetch, JWT bearer header)"]
        Demo["Demo sandbox (local browser data, separate from real accounts)"]
    end

    subgraph Backend ["Backend (Spring Boot 3.3.13 / Java 21)"]
        Security["Spring Security 6 (JWT filter, BCrypt, rate limiting)"]
        Controllers["REST Controllers (/api/...)"]
        Services["Services (workspace-membership + role checks, transactions)"]
        LockMgr["IssueKeyGenerator (pessimistic locking)"]
        WebhookHandler["GitHubWebhookController (HMAC-SHA256, always verified)"]
    end

    PG[("PostgreSQL 16")]
    Redis[("Redis 7 — optional, disabled unless CACHE_TYPE=redis")]
    GitHub["GitHub (webhooks in, commit reads)"]

    UI --> API
    UI -. demo mode only .-> Demo
    API --> Security
    Security --> Controllers
    Controllers --> Services
    Services --> LockMgr
    Services --> PG
    LockMgr --> PG
    Services -. only if cache enabled .-> Redis
    GitHub --> WebhookHandler
    WebhookHandler --> Services
    Services -->|read commits| GitHub
```

There is no reverse-proxy layer in this repo; the frontend talks to the backend API directly (`NEXT_PUBLIC_API_URL`).

---

## Engineering notes

### 1. Concurrency-safe issue keys

Issues need project-prefixed sequential keys (`DEV-1`, `DEV-2`). `SELECT MAX(issue_number) + 1` races under concurrent creation and produces duplicates. Instead, each project has a `ProjectIssueSequence` row, and `IssueKeyGenerator` increments it under a JPA `PESSIMISTIC_WRITE` lock (`SELECT ... FOR UPDATE`) in its own `REQUIRES_NEW` transaction, so concurrent creators serialize on that one row and get distinct, monotonic keys.

Verified by `IssueKeyGeneratorConcurrencyIntegrationTest`: 10 threads requesting keys simultaneously (synchronized with a `CountDownLatch`) receive `CONCUR-1` through `CONCUR-10` with no duplicates.

### 2. Workspace isolation and roles

Every workspace/project/issue/comment/label operation resolves back to its containing workspace, and `WorkspaceSecurityService` checks that the caller is a member (and, for admin/destructive actions, has a sufficient role) before the service does any work. Label operations are scoped to their project, so a label from another project/workspace cannot be attached or deleted through a different project. Checks are explicit service-layer calls — there is no method-security annotation layer.

This is a membership check per request, not a claim of perfection: permissions inside a workspace are coarse (see Limitations), and you should still review the code before trusting it with anything sensitive.

### 3. GitHub webhooks (inbound, HMAC-verified)

`GitHubWebhookController` (`POST /api/webhooks/github`) reads the raw body with a 5 MB cap and verifies the `X-Hub-Signature-256` HMAC-SHA256 over those exact bytes **before** parsing any JSON, comparing in constant time (`MessageDigest.isEqual` on the decoded MAC). The secret is the per-repo server-generated secret returned once at connect time (falling back to a global `GITHUB_WEBHOOK_SECRET` only for repos without one); it is never client-supplied or derived in the browser. Unknown repo, malformed payload, and bad signature all return the same 401 (no tracked/untracked oracle); oversized bodies return 413. A delivery id is only marked seen after successful handling + commit, so failed deliveries can be redelivered.

Commit messages, branch names, and PR titles are scanned for issue keys (`DEV-123`, `[PLAT-42]`, `#CORE-9`); closing keywords (`fixes`, `closes`, `resolves`) move the referenced issue to `DONE` and write a `github_activities` row. A manual "sync" reads recent commits from the GitHub API; connecting a repo does not auto-sync. Connect first verifies the repo exists and is public via an unauthenticated GitHub API call (the server token is not lent to an unverified repo) and stores owner/name lowercase. Nothing is written back to GitHub.

### 4. Auth details

- Passwords are BCrypt-hashed; login errors are generic (no "user not found" vs "wrong password" distinction).
- The JWT filter validates the token **and loads the user from the database on each request** (`CustomUserDetailsService.loadUserById`). That is a deliberate trade: one indexed lookup per request, in exchange for deleted/disabled users losing access immediately instead of at token expiry. Tokens themselves are not revocable before expiry (see Limitations).
- `JWT_SECRET` is required and the backend refuses to start without a strong one (see setup). There is no built-in default secret.
- Auth and webhook endpoints are rate-limited: separate per-IP login (30/min) and register (20/min) buckets, a per-account bucket (10/min, keyed by a hash of the submitted email, so IP rotation does not reset it), webhook 120/min, general API 1200/min. Behind a trusted proxy (e.g. Render/Cloudflare) set `TRUST_PROXY=true` so buckets key on the real client IP — proxies append to `X-Forwarded-For` rather than sanitizing it, so the limiter uses `CF-Connecting-IP` when present, else the rightmost `X-Forwarded-For` hop (the one the proxy appended; the leftmost value is client-written and spoofable). Leave it `false` when directly exposed. Request bodies are capped too: 16 KB on login/register and 256 KB on other API writes (413 beyond that; the webhook keeps its own 5 MB cap). Buckets are in-memory and per-instance.
- JWT issuer is required on validation (not just written at mint time), `JWT_EXPIRATION_MS` is capped at 7 days, and placeholder secrets (`replace-with-...`, `change-me`, low-entropy repeats) fail startup just like missing/short ones. Only `/actuator/health` is exposed; every other actuator endpoint is denied.
- Non-members get 404 for workspaces/projects/issues, identical to nonexistent IDs (no existence oracle); members with an insufficient role still get 403. Issue keys are per-project: `GET /api/issues/key/{key}` returns 400 if the key exists in several of your projects — pass `?projectId=` to scope it. Issue list page size is capped at 200, search treats `%`/`_` literally, and avatar URLs must be https.

### 5. Count queries

Workspace member/project counts use SQL `COUNT(*)` repository queries (`countByWorkspaceId`) instead of loading entity collections and calling `.size()`.

---

## Data model

```
users ──< workspace_members >── workspaces ──< projects ──< issues ──< issue_comments
                                      │              │          ├──< issue_labels >── labels
                                      │              │          └──< github_activities
                                      │              ├── project_issue_sequences (last_number per project)
                                      │              └── github_repositories (connected repo, if any)
                                      └── owner_id ──> users
issues: status TODO/IN_PROGRESS/IN_REVIEW/DONE · priority LOW/MEDIUM/HIGH/CRITICAL · type TASK/BUG/FEATURE
workspace_members.role: OWNER/ADMIN/MEMBER · comments are flat (no parent comment)
```

---

## Tech stack

### Backend
- **Java 21, Spring Boot 3.3.13** (embedded Tomcat, Actuator health)
- **Spring Security 6 + JJWT 0.12.6** — JWT bearer filter, BCrypt
- **Spring Data JPA / Hibernate 6** — pessimistic locking, specifications
- **PostgreSQL 16**
- **Redis 7 (optional, bring your own)** — only used if `CACHE_TYPE=redis`; disabled by default, and Compose does not run one (nothing is `@Cacheable` today; the cache serializer deliberately has no polymorphic default typing)
- **Maven**

### Frontend
- **Next.js 15.5 (App Router), React 19, TypeScript 5**
- **Tailwind CSS 3.4, Lucide React**
- **Browser `fetch`** for API calls

### Infrastructure & CI
- **Docker / Docker Compose** — PostgreSQL (bound to `127.0.0.1` only), backend, frontend. No Redis container.
- **GitHub Actions** — backend tests against PostgreSQL/Redis service containers, frontend lint/build
- Hosted at [devflow.devs.li](https://devflow.devs.li): frontend on Vercel, backend on Render free tier (hence cold starts)

---

## Getting started

### Environment variables

Copy `.env.example` to `.env` and fill it in. The important ones:

| Variable | Required | Notes |
|---|---|---|
| `JWT_SECRET` | **Yes** | Signing secret, at least 32 characters. Backend fails fast at startup if missing/weak — there is no default. Generate one: `openssl rand -base64 48` |
| `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` / `POSTGRES_PORT` | For Docker Compose | Database credentials for the Compose PostgreSQL container. Pick your own password; don't reuse the example. |
| `SPRING_DATASOURCE_URL` / `SPRING_DATASOURCE_USERNAME` / `SPRING_DATASOURCE_PASSWORD` | Running backend directly / production | JDBC URL (e.g. `jdbc:postgresql://localhost:5432/devflow`) and credentials. Note: the backend reads these `SPRING_DATASOURCE_*` names — a bare `DATABASE_URL` is **not** read. In the `prod` profile, `PGHOST`/`PGPORT`/`PGDATABASE`/`PGUSER`/`PGPASSWORD` are accepted as fallbacks. |
| `GITHUB_WEBHOOK_SECRET` | Only for GitHub webhooks | Server-side secret; set the same value in your GitHub repo's webhook settings. Webhook deliveries are rejected if signatures don't verify. Generate: `openssl rand -hex 32` |
| `GITHUB_TOKEN` | Optional | Server token. Not lent to user-triggered calls unless `GITHUB_USE_SERVER_TOKEN=true`; never used for connect-time existence checks. If you opt in, use a read-only token. |
| `GITHUB_USE_SERVER_TOKEN` | Optional | `false` (default) keeps the server token out of user-triggered GitHub calls. |
| `TRUST_PROXY` | Behind Render/proxy | `true` only behind a trusted proxy (e.g. Render/Cloudflare), so rate limiting keys on the real client IP (`CF-Connecting-IP`, else the rightmost `X-Forwarded-For` hop). Leave `false` when directly exposed. |
| `CORS_ALLOWED_ORIGINS` | Recommended | Comma-separated frontend origins allowed to call the API. |
| `NEXT_PUBLIC_API_URL` | Frontend | Backend base URL the browser calls, e.g. `http://localhost:8080`. |
| `JWT_EXPIRATION_MS` | Optional | Token lifetime; default `86400000` (24h), hard cap 7 days — startup fails outside that range. |
| `PORT` | Optional | Backend port; default `8080`. |
| `CACHE_TYPE` | Optional | `none` (default, caching disabled) or `redis`. |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` | Only if `CACHE_TYPE=redis` | Redis connection for the optional cache. |
| `SPRING_PROFILES_ACTIVE` | Optional | e.g. `prod` for the production profile. |
| `SPRING_JPA_HIBERNATE_DDL_AUTO` | Optional | Hibernate schema mode; see the `ddl-auto` limitation above. |

Never commit a real `.env`. If a secret was ever committed or shared, rotate it — treat it as compromised.

### Option A: Docker Compose

```bash
git clone https://github.com/sanjaykamal2006/devflow.git
cd devflow
cp .env.example .env
# edit .env: set JWT_SECRET (openssl rand -base64 48) and POSTGRES_PASSWORD
docker compose up --build
```

- Frontend: http://localhost:3000
- Backend API: http://localhost:8080/api (health: http://localhost:8080/api/health)
- PostgreSQL: `localhost:5432` (bound to `127.0.0.1` only, not reachable from the LAN)

### Option B: From source

Prerequisites: Java 21, Maven 3.9+, Node.js 20+, and a PostgreSQL 16 database (Docker is the easy way).

The example values below match each other, so the commands work copy-pasted for local development. They are **local-only placeholders**: before using DevFlow anywhere shared or public, replace the JWT secret with your own (`openssl rand -base64 48`) and change the database password in **both** places it appears.

```bash
# Pick your own password and reuse the SAME value for the backend below.
export POSTGRES_PASSWORD="$(openssl rand -hex 16)"
docker run -d --name devflow-postgres -p 127.0.0.1:5432:5432 \
  -e POSTGRES_DB=devflow -e POSTGRES_USER=devflow \
  -e POSTGRES_PASSWORD="$POSTGRES_PASSWORD" postgres:16-alpine
```

Backend (Redis is not needed; caching is off by default):

```bash
cd backend
export JWT_SECRET="$(openssl rand -base64 48)"   # >=32 chars, no placeholder
export SPRING_DATASOURCE_URL="jdbc:postgresql://localhost:5432/devflow"
export SPRING_DATASOURCE_USERNAME="devflow"
export SPRING_DATASOURCE_PASSWORD="$POSTGRES_PASSWORD"   # same value as above
mvn spring-boot:run        # listens on :8080, fails fast if JWT_SECRET is missing/weak
```

Frontend:

```bash
cd frontend
npm install
NEXT_PUBLIC_API_URL=http://localhost:8080 npm run dev
```

Open http://localhost:3000, register, create a workspace, and add a project.

To enable GitHub automation, also set `GITHUB_WEBHOOK_SECRET` on the backend, connect the repo from the project page, and add a webhook in the GitHub repo pointing at `https://<your-backend>/api/webhooks/github` with the same secret (content type `application/json`, push + pull request events).

### Existing-database note: GitHub repo lowercase uniqueness

Owner/name are now stored lowercase so `Foo/Bar` and `foo/bar` cannot both connect. On a database created before this change, lowercase existing rows and add the functional unique index once (resolve any duplicates first):

```sql
UPDATE github_repositories SET repo_owner = LOWER(repo_owner), repo_name = LOWER(repo_name);
CREATE UNIQUE INDEX IF NOT EXISTS uq_github_repo_owner_name_lower
  ON github_repositories (LOWER(repo_owner), LOWER(repo_name));
```

---

## CLI (experimental)

`frontend/cli/devflow.mjs` is a small, dependency-free Node 18+ companion for the real API. It is experimental: it covers login, listing a project's issues, creating an issue, and moving an issue to `IN_PROGRESS`/`DONE` by key. Every command talks to the backend under `/api/...`; if a request fails, the CLI prints the error and exits non-zero — it never invents a success or falls back to fake data. The one exception is `demo`, which prints clearly-labelled sample data offline and touches nothing.

```bash
node frontend/cli/devflow.mjs login            # prompts for API URL, email, password
node frontend/cli/devflow.mjs list DEV         # issues in project DEV
node frontend/cli/devflow.mjs create "Fix login redirect" DEV
node frontend/cli/devflow.mjs start DEV-1      # IN_PROGRESS + git branch feature/dev-1
node frontend/cli/devflow.mjs done DEV-1       # DONE
node frontend/cli/devflow.mjs whoami
node frontend/cli/devflow.mjs logout
```

Config (API URL + token) is stored in `~/.devflowrc.json` (mode `0600`); `DEVFLOW_API_URL` / `DEVFLOW_TOKEN` environment variables override it. Against the hosted backend, expect the first command after idle to wait out a Render cold start.

---

## Tests

Backend tests (25+; the table below is the original 25-test suite, newer fix-round tests are additional):

```bash
cd backend
mvn test
```

| Test class | Category | What it verifies | Tests |
|---|---|---|:---:|
| `IssueKeyGeneratorConcurrencyIntegrationTest` | Concurrency | 10 parallel threads generate monotonic keys (`CONCUR-1`–`CONCUR-10`), no duplicates | 1 |
| `DeletionAndRbacIntegrationTest` | Security & DB | `MEMBER` issue deletion rejected (403); `ADMIN`/`OWNER` allowed; cascading cleanup | 4 |
| `GitHubWebhookAutomationIntegrationTest` | Integration | `fixes`/`closes`/`resolves` commits and merged PRs move issues to `DONE` | 1 |
| `AuthControllerIntegrationTest` | API integration | Register/login flow and JWT issuance | 1 |
| `IssueApiIntegrationTest` | API integration | Workspace → project → issue lifecycle; non-member access rejected | 1 |
| `AuthServiceTest` | Unit | Registration validation, BCrypt hashing, duplicate-email rejection | 4 |
| `GitHubIssueKeyExtractorTest` | Unit | Issue-key and closing-keyword extraction edge cases | 5 |
| `IssueKeyGeneratorTest` | Unit | Sequential key incrementation | 2 |
| `IssueServiceTest` | Unit | Issue service behaviour | 2 |
| `WorkspaceSecurityServiceTest` | Unit | Role boundaries and cross-workspace denial | 4 |
| **Total (original suite)** | | | **25** |

Frontend checks:

```bash
cd frontend
npm run lint
npm run build
```

---

## REST API

All endpoints return JSON (`{ success, message, data, timestamp }`; lists are paged). Protected endpoints require `Authorization: Bearer <token>`. Base path is `/api`.

### Auth & users
| Method | Endpoint | Description | Auth |
|---|---|---|---|
| `POST` | `/api/auth/register` | Register (no email verification). Always the same generic 201, no token returned — call `/login` next | No |
| `POST` | `/api/auth/login` | Login, returns JWT | No |
| `POST` | `/api/auth/logout` | Logout (client discards token; no server revocation) | Yes |
| `GET` | `/api/users/me` | Current user profile | Yes |
| `PATCH` | `/api/users/me` | Update profile | Yes |
| `POST` | `/api/users/me/change-password` | Change password; body `{ currentPassword, newPassword }`, current password required. Already-issued tokens are not revoked | Yes |
| `GET` | `/api/health` | Health check | No |

### Workspaces
| Method | Endpoint | Description | Auth |
|---|---|---|---|
| `GET` | `/api/workspaces` | Workspaces you belong to | Yes |
| `POST` | `/api/workspaces` | Create workspace (you become `OWNER`) | Yes |
| `GET` | `/api/workspaces/{id}` | Workspace details | Member |
| `PATCH` | `/api/workspaces/{id}` | Rename workspace | ADMIN/OWNER |
| `DELETE` | `/api/workspaces/{id}` | Delete workspace and its contents | OWNER |
| `GET` | `/api/workspaces/{id}/members` | List members | Member |
| `POST` | `/api/workspaces/{id}/members` | Add member by email. Always the same generic 201 (added / already member / no account are indistinguishable) | ADMIN/OWNER |
| `PATCH` | `/api/workspaces/{id}/members/{userId}` | Change member role | ADMIN/OWNER |
| `DELETE` | `/api/workspaces/{id}/members/{userId}` | Remove member | ADMIN/OWNER |
| `POST` | `/api/workspaces/{id}/transfer-ownership` | Transfer ownership to an existing member; body `{ userId }` | OWNER |

### Projects
| Method | Endpoint | Description | Auth |
|---|---|---|---|
| `GET` | `/api/workspaces/{workspaceId}/projects` | List projects | Member |
| `POST` | `/api/workspaces/{workspaceId}/projects` | Create project | ADMIN/OWNER |
| `GET` | `/api/projects/{id}` | Project details | Member |
| `PATCH` | `/api/projects/{id}` | Update project | ADMIN/OWNER |
| `DELETE` | `/api/projects/{id}` | Delete project and its issues | ADMIN/OWNER |

### Issues
| Method | Endpoint | Description | Auth |
|---|---|---|---|
| `GET` | `/api/projects/{projectId}/issues` | Paged, filterable issue list | Member |
| `POST` | `/api/projects/{projectId}/issues` | Create issue (generates key) | Member |
| `GET` | `/api/issues/{id}` | Issue by UUID | Member |
| `GET` | `/api/issues/key/{key}` | Issue by key (e.g. `DEV-1`); add `?projectId=` if the key exists in several of your projects | Member |
| `PATCH` | `/api/issues/{id}` | Update title/description/priority/type | Member |
| `PATCH` | `/api/issues/{id}/status` | Set status (`TODO`/`IN_PROGRESS`/`IN_REVIEW`/`DONE`) | Member |
| `PATCH` | `/api/issues/{id}/assign` | Assign/unassign | Member |
| `DELETE` | `/api/issues/{id}` | Delete issue | ADMIN/OWNER |
| `POST` | `/api/issues/{id}/labels/{labelId}` | Attach label (label must belong to the issue's project) | Member |
| `DELETE` | `/api/issues/{id}/labels/{labelId}` | Detach label | Member |

### Comments (flat list per issue)
| Method | Endpoint | Description | Auth |
|---|---|---|---|
| `GET` | `/api/issues/{issueId}/comments` | List comments | Member |
| `POST` | `/api/issues/{issueId}/comments` | Add comment | Member |
| `PATCH` | `/api/comments/{id}` | Edit comment | Author |
| `DELETE` | `/api/comments/{id}` | Delete comment | Author/ADMIN |

### Labels
| Method | Endpoint | Description | Auth |
|---|---|---|---|
| `GET` | `/api/projects/{projectId}/labels` | List labels | Member |
| `POST` | `/api/projects/{projectId}/labels` | Create label | Member |
| `DELETE` | `/api/projects/{projectId}/labels/{labelId}` | Delete label (scoped to that project) | Member |

### GitHub (one-way: inbound only)
| Method | Endpoint | Description | Auth |
|---|---|---|---|
| `POST` | `/api/projects/{projectId}/github` | Connect an existing **public** GitHub repository (existence verified via GitHub API; ownership not proven) | ADMIN/OWNER |
| `GET` | `/api/projects/{projectId}/github` | Connected repository | Member |
| `DELETE` | `/api/projects/{projectId}/github` | Disconnect repository | ADMIN/OWNER |
| `POST` | `/api/projects/{projectId}/github/sync` | Read recent commits from GitHub and link activity | Member |
| `GET` | `/api/issues/{issueId}/github-activity` | Commit/PR activity linked to an issue | Member |
| `POST` | `/api/webhooks/github` | GitHub webhook receiver; HMAC-SHA256 over the raw body verified before parsing, against the per-repo secret | Signed payload |

---

## Tradeoffs

- **Pessimistic locking for issue keys** guarantees gapless sequential keys per project at the cost of serializing issue creation within a project for the duration of one row update. Fine at this scale; a Hi/Lo allocator would be the next step if a single project ever needed hundreds of creations per second.
- **JWT + per-request user lookup** trades one indexed DB read per request for immediate effect when a user is deleted/disabled. Tokens can't be revoked early — a denylist would be needed for that.
- **Caching off by default** keeps workspace-isolation checks simple and always current. Redis can be enabled (`CACHE_TYPE=redis`), but no entity caching is relied on for correctness or claimed for performance.
- **No real-time updates**: plain REST + refresh. WebSockets are a possible future step, not a current feature.
- **Free-tier hosting** keeps cost at zero and accepts cold starts and platform limits (see Limitations).

---

## License

MIT — see [LICENSE](LICENSE).

---

Built by [Sanjay Kamal S](https://github.com/sanjaykamal2006) · [sanjaykamal1908@gmail.com](mailto:sanjaykamal1908@gmail.com)
