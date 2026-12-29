<div align="center">

<img src="frontend/public/icon.svg" width="80" alt="DevFlow logo" />

# DevFlow — Issue Tracking for Solo Developers

[![Live](https://img.shields.io/badge/Live-devflow.devs.li-000000?style=for-the-badge)](https://devflow.devs.li)

A small issue tracker for solo developers and small teams. Try the sandbox — no account needed, demo data stays in your browser.

</div>

---

## Why

I built [Loop](https://loop-app.runs-on.dev) alone and kept losing track of bugs. DevFlow is the place I wanted for them: one board, no ceremony.

## What it does

- **Workspaces & projects** — invite members by email (they need an account first), roles, ownership transfer.
- **Issues** — board and list views, status/priority/type, labels, due dates, assignees, comments, saved views, search and filters.
- **GitHub webhooks** — connect a repo; pushes and PRs update linked issues. Signatures are always verified (HMAC).
- **Command palette & shortcuts** — jump anywhere with `Cmd/Ctrl+K`.
- **Data export** — your issues and account data as JSON/CSV.
- **Demo sandbox** — full UI, local data only, clearly labelled.

## Stack

| Part | Tech |
|---|---|
| Frontend | Next.js 15, React 19, TypeScript, Tailwind CSS |
| Backend | Java 21, Spring Boot 3.3, Spring Security (JWT + BCrypt) |
| Database | PostgreSQL 16 |
| Hosting | Vercel (frontend), Render free tier (backend) |

## Run it

Docker (easiest):

```bash
cp .env.example .env   # set JWT_SECRET and POSTGRES_PASSWORD
docker compose up --build
```

From source: backend needs JDK 21 + PostgreSQL, frontend needs Node 20.

```bash
cd backend && ./mvnw spring-boot:run
cd frontend && npm install && npm run dev
```

Required env: `JWT_SECRET` (32+ chars — backend refuses to start without it), database URL/username/password. See `.env.example` for the full list.

## Tests

```bash
cd backend && ./mvnw test     # 51 tests
cd frontend && npm test       # 9 tests
```

CI runs both on every PR; `main` is protected.

## Honest limits

- No password-reset or verification email yet — keep your password safe.
- Backend is on a free tier: first request after idle can take ~1 minute to wake.
- Invites only work for people who already have an account; no invite email is sent.
- Notifications are in-browser only. No billing, no 2FA/OAuth yet.
- Schema is managed by Hibernate, not versioned migrations — back up before upgrading.

## License

MIT — see [LICENSE](LICENSE).

---

Built by **Sanjay Kamal S** · [GitHub](https://github.com/sanjaykamal2006) · sanjaykamal1908@gmail.com
