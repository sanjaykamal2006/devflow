#!/usr/bin/env node

/**
 * DevFlow CLI (experimental)
 *
 * Small companion for the real DevFlow API. Zero external dependencies,
 * Node.js 18+ (uses global fetch).
 *
 * Honesty rules, enforced below:
 * - Talks to the backend's real base path: /api/...
 * - If a request fails, the command prints the error and exits non-zero.
 *   It never prints a fake success and never falls back to invented data.
 * - The only offline output is `demo`, which prints clearly labelled
 *   sample data and touches neither the network nor your account.
 *
 * Config: ~/.devflowrc.json (written mode 0600).
 * Overrides: DEVFLOW_API_URL, DEVFLOW_TOKEN environment variables.
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execSync } from 'node:child_process';
import readline from 'node:readline';

const RC_PATH = path.join(os.homedir(), '.devflowrc.json');
const DEFAULT_API_URL = 'https://devflow-api-zz68.onrender.com';
// The hosted backend is on a free tier and cold-starts after idle time;
// a short timeout would fail the first command through no fault of the user.
const TIMEOUT_MS = 60_000;

const c = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  cyan: '\x1b[36m',
  emerald: '\x1b[32m',
  amber: '\x1b[33m',
  rose: '\x1b[31m',
  zinc: '\x1b[90m',
};

class CliError extends Error {}

function readConfig() {
  let file = {};
  if (fs.existsSync(RC_PATH)) {
    try {
      file = JSON.parse(fs.readFileSync(RC_PATH, 'utf-8'));
    } catch {
      throw new CliError(`${RC_PATH} is not valid JSON. Fix it or delete it and run "devflow login" again.`);
    }
  }
  return {
    apiUrl: (process.env.DEVFLOW_API_URL || file.apiUrl || DEFAULT_API_URL).replace(/\/$/, ''),
    token: process.env.DEVFLOW_TOKEN || file.token || '',
    userEmail: file.userEmail || '',
  };
}

function saveConfig(cfg) {
  fs.writeFileSync(RC_PATH, JSON.stringify(cfg, null, 2), { encoding: 'utf-8', mode: 0o600 });
  try {
    fs.chmodSync(RC_PATH, 0o600);
  } catch {
    /* best effort on filesystems without POSIX modes */
  }
}

function prompt(question, { hide = false } = {}) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  if (hide) {
    // Mute echo so the password is not shown (or left in scrollback).
    rl._writeToOutput = (str) => {
      if (str.includes(question)) rl.output.write(question);
    };
  }
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      if (hide) process.stdout.write('\n');
      resolve(answer.trim());
    });
  });
}

/**
 * One API call. Returns the unwrapped `data` field of the backend's
 * { success, message, data, timestamp } envelope.
 * Throws CliError on any failure — callers must not catch-and-pretend.
 */
async function request(endpoint, { method = 'GET', body, auth = true } = {}) {
  const cfg = readConfig();
  if (auth && !cfg.token) {
    throw new CliError('Not logged in. Run "devflow login" first.');
  }
  const url = `${cfg.apiUrl}${endpoint}`;
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(auth && cfg.token ? { Authorization: `Bearer ${cfg.token}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    const why = err.name === 'TimeoutError' || err.name === 'AbortError'
      ? `no response within ${TIMEOUT_MS / 1000}s (the free-tier backend may still be waking up — try again)`
      : err.message;
    throw new CliError(`Could not reach ${url}: ${why}`);
  }

  const text = await res.text().catch(() => '');
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    /* non-JSON error body; handled below */
  }

  if (!res.ok) {
    const detail = json?.message || text.slice(0, 300) || res.statusText;
    const hint = res.status === 401 ? ' Your session may have expired — run "devflow login" again.' : '';
    throw new CliError(`API error ${res.status} on ${method} ${endpoint}: ${detail}.${hint}`);
  }
  // The backend envelope is { success, message, data, timestamp }. A 200
  // with success !== true is still a failure — never report it as success.
  if (json && typeof json === 'object' && 'success' in json && json.success !== true) {
    throw new CliError(
      `API reported failure on ${method} ${endpoint}: ${json.message || 'success flag was not true'}.`,
    );
  }
  return json && 'data' in json ? json.data : json;
}

/** Find a project by its key (e.g. DEV) across the user's workspaces. */
async function resolveProject(projectKey) {
  const workspaces = await request('/api/workspaces');
  const projects = [];
  for (const ws of workspaces ?? []) {
    const list = await request(`/api/workspaces/${ws.id}/projects`);
    for (const p of list ?? []) projects.push(p);
  }
  if (projects.length === 0) {
    throw new CliError('No projects found in your workspaces. Create one in the web app first.');
  }
  if (!projectKey) {
    if (projects.length === 1) return projects[0];
    throw new CliError(
      `Multiple projects exist; specify a project key: ${projects.map((p) => p.key).join(', ')}`,
    );
  }
  const match = projects.find((p) => p.key?.toUpperCase() === projectKey.toUpperCase());
  if (!match) {
    throw new CliError(
      `Project "${projectKey}" not found. Your projects: ${projects.map((p) => p.key).join(', ')}`,
    );
  }
  return match;
}

async function issueByKey(issueKey) {
  if (!issueKey) throw new CliError('Missing issue key. Example: devflow start DEV-1');
  const key = issueKey.trim().toUpperCase();
  const issue = await request(`/api/issues/key/${encodeURIComponent(key)}`);
  if (!issue?.id) throw new CliError(`Issue ${key} not found.`);
  return issue;
}

function renderTable(issues) {
  const line = '-'.repeat(80);
  console.log(`${c.dim}${line}${c.reset}`);
  console.log(`${c.bold}${'KEY'.padEnd(10)} ${'PRIORITY'.padEnd(12)} ${'STATUS'.padEnd(14)} TITLE${c.reset}`);
  console.log(`${c.dim}${line}${c.reset}`);
  for (const item of issues) {
    const key = (item.issueKey || 'N/A').padEnd(10);
    const priority = (item.priority || 'MEDIUM').padEnd(12);
    const status = (item.status || 'TODO').padEnd(14);
    console.log(`${key} ${priority} ${status} ${(item.title || '').slice(0, 42)}`);
  }
  console.log(`${c.dim}${line}${c.reset}`);
}

// --- Commands ---------------------------------------------------------------

async function handleLogin() {
  const cfg = readConfig();
  const apiInput = await prompt(`API URL [${cfg.apiUrl}]: `);
  const apiUrl = (apiInput || cfg.apiUrl).replace(/\/$/, '');
  const email = await prompt('Email: ');
  if (!email) throw new CliError('Email cannot be empty.');
  const password = await prompt('Password: ', { hide: true });
  if (!password) throw new CliError('Password cannot be empty.');

  console.log(`${c.zinc}Authenticating with ${apiUrl} (first call may wait out a cold start)...${c.reset}`);
  // Temporarily point request() at the chosen URL via env override.
  process.env.DEVFLOW_API_URL = apiUrl;
  delete process.env.DEVFLOW_TOKEN;
  const data = await request('/api/auth/login', {
    method: 'POST',
    body: { email, password },
    auth: false,
  });
  const token = data?.accessToken || data?.token;
  if (!token) throw new CliError('Login response did not contain a token; nothing was saved.');

  saveConfig({ apiUrl, token, userEmail: data.user?.email || email });
  console.log(`${c.emerald}Logged in as ${data.user?.email || email}. Token saved to ${RC_PATH} (mode 0600).${c.reset}`);
}

async function handleList(projectKey) {
  const project = await resolveProject(projectKey);
  const page = await request(`/api/projects/${project.id}/issues?size=100`);
  const issues = page?.content ?? [];
  console.log(`${c.bold}DevFlow issues — ${project.key} (${project.name})${c.reset}`);
  if (issues.length === 0) {
    console.log(`${c.zinc}No issues in this project.${c.reset}`);
    return;
  }
  renderTable(issues);
  if (page.totalElements > issues.length) {
    console.log(`${c.zinc}Showing ${issues.length} of ${page.totalElements} issues.${c.reset}`);
  }
}

function assertNoUnknownFlags(command, args, allowed = []) {
  for (const arg of args) {
    if (arg.startsWith('-') && arg !== '-') {
      const flag = arg.split('=')[0];
      if (!allowed.includes(flag)) {
        throw new CliError(
          `Unknown flag "${arg}" for "devflow ${command}". Run "devflow help" to see valid options.`,
        );
      }
    }
  }
}

function assertArgCount(command, args, max, usage) {
  if (args.length > max) {
    throw new CliError(`Too many arguments for "devflow ${command}". Usage: ${usage}`);
  }
}

async function handleCreate(args) {
  // devflow create "Title" [PROJECT-KEY] [--priority LOW|MEDIUM|HIGH|CRITICAL]
  assertNoUnknownFlags('create', args, ['--priority']);
  let priority = 'MEDIUM';
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--priority' || args[i].startsWith('--priority=')) {
      const value = args[i].includes('=') ? args[i].split('=')[1] : args[++i];
      priority = (value || '').toUpperCase();
      if (!['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(priority)) {
        throw new CliError('--priority must be one of LOW, MEDIUM, HIGH, CRITICAL.');
      }
    } else {
      positional.push(args[i]);
    }
  }
  assertArgCount('create', positional, 2, 'devflow create "<title>" [project-key] [--priority LOW|MEDIUM|HIGH|CRITICAL]');
  const [title, projectKey] = positional;
  if (!title) throw new CliError('Missing issue title. Example: devflow create "Fix login redirect" DEV');

  const project = await resolveProject(projectKey);
  const issue = await request(`/api/projects/${project.id}/issues`, {
    method: 'POST',
    body: { title, description: 'Created via DevFlow CLI.', priority, issueType: 'TASK' },
  });
  console.log(
    `${c.emerald}Created ${c.bold}${issue.issueKey}${c.reset}${c.emerald} in ${project.key}: "${issue.title}" ` +
      `(priority ${issue.priority}, status ${issue.status}).${c.reset}`,
  );
}

async function setStatus(issueKey, status) {
  const issue = await issueByKey(issueKey);
  const updated = await request(`/api/issues/${issue.id}/status`, {
    method: 'PATCH',
    body: { status },
  });
  console.log(`${c.emerald}${updated.issueKey || issue.issueKey} is now ${updated.status || status}.${c.reset}`);
  return issue;
}

async function handleStart(issueKey) {
  const issue = await setStatus(issueKey, 'IN_PROGRESS');
  const branchName = `feature/${issue.issueKey.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
  try {
    execSync(`git checkout -b ${branchName}`, { stdio: 'pipe' });
    console.log(`${c.cyan}Created and switched to git branch: ${c.bold}${branchName}${c.reset}`);
  } catch (gitErr) {
    // The status change above really happened; say exactly what did not.
    const detail = (gitErr.stderr?.toString() || gitErr.message || '').trim().split('\n')[0];
    console.log(`${c.amber}Note: issue status was updated, but the git branch was not created (${detail}).${c.reset}`);
  }
}

async function handleDone(issueKey) {
  await setStatus(issueKey, 'DONE');
}

async function handleWhoami() {
  const cfg = readConfig();
  console.log(`${c.bold}DevFlow CLI${c.reset}`);
  console.log(`  API:    ${cfg.apiUrl}`);
  console.log(`  Config: ${RC_PATH}`);
  if (!cfg.token) throw new CliError('Not logged in. Run "devflow login" first.');
  const me = await request('/api/users/me');
  console.log(`  User:   ${me.fullName ? `${me.fullName} <${me.email}>` : me.email}`);
  console.log(`  Token:  present (not shown)`);
}

function handleLogout() {
  if (fs.existsSync(RC_PATH)) {
    fs.unlinkSync(RC_PATH);
    console.log(`${c.emerald}Logged out. Removed ${RC_PATH}.${c.reset}`);
    console.log(`${c.zinc}Note: the token itself stays valid until it expires; there is no server-side revocation.${c.reset}`);
  } else {
    console.log(`${c.zinc}No saved config at ${RC_PATH}; nothing to remove.${c.reset}`);
  }
}

function handleDemo() {
  console.log(`${c.amber}${c.bold}SAMPLE DATA — offline demo only. Nothing here is real or saved.${c.reset}\n`);
  renderTable([
    { issueKey: 'DEV-1', priority: 'HIGH', status: 'IN_PROGRESS', title: 'Example: fix login redirect' },
    { issueKey: 'DEV-2', priority: 'CRITICAL', status: 'TODO', title: 'Example: rotate the JWT secret' },
    { issueKey: 'DEV-3', priority: 'MEDIUM', status: 'IN_REVIEW', title: 'Example: board filter cleanup' },
    { issueKey: 'DEV-4', priority: 'LOW', status: 'DONE', title: 'Example: update the README' },
  ]);
  console.log(`\nRun ${c.cyan}devflow login${c.reset} to work with your real projects.`);
}

function printHelp() {
  console.log(`${c.bold}DevFlow CLI (experimental)${c.reset}

${c.bold}USAGE:${c.reset}
  devflow <command> [options]

${c.bold}COMMANDS:${c.reset}
  ${c.cyan}login${c.reset}                          Log in with email + password (token saved to ~/.devflowrc.json)
  ${c.cyan}list${c.reset} [project-key]             List issues in a project, e.g. devflow list DEV
  ${c.cyan}create${c.reset} "<title>" [project-key] [--priority LOW|MEDIUM|HIGH|CRITICAL]
  ${c.cyan}start${c.reset} <issue-key>              Set IN_PROGRESS and create git branch feature/<key>
  ${c.cyan}done${c.reset} <issue-key>               Set DONE
  ${c.cyan}whoami${c.reset}                         Show API URL and the logged-in user (verified with the server)
  ${c.cyan}logout${c.reset}                         Delete the saved config
  ${c.cyan}demo${c.reset}                           Print labelled sample data (offline, touches nothing)
  ${c.cyan}help${c.reset}                           This help

Every command except demo/help talks to the real API under /api/... and
exits non-zero with the server's error if anything fails. The hosted
backend cold-starts on a free tier, so the first command may take a while.

Overrides: DEVFLOW_API_URL, DEVFLOW_TOKEN environment variables.`);
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  const cmd = (command || '').toLowerCase();
  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    return;
  }
  switch (cmd) {
    case 'login':
      assertNoUnknownFlags(cmd, args);
      assertArgCount(cmd, args, 0, 'devflow login');
      await handleLogin();
      break;
    case 'list':
    case 'ls':
      assertNoUnknownFlags(cmd, args);
      assertArgCount(cmd, args, 1, 'devflow list [project-key]');
      await handleList(args[0]);
      break;
    case 'create':
    case 'new':
    case 'add':
      await handleCreate(args);
      break;
    case 'start':
      assertNoUnknownFlags(cmd, args);
      assertArgCount(cmd, args, 1, 'devflow start <issue-key>');
      await handleStart(args[0]);
      break;
    case 'done':
      assertNoUnknownFlags(cmd, args);
      assertArgCount(cmd, args, 1, 'devflow done <issue-key>');
      await handleDone(args[0]);
      break;
    case 'whoami':
      assertNoUnknownFlags(cmd, args);
      assertArgCount(cmd, args, 0, 'devflow whoami');
      await handleWhoami();
      break;
    case 'logout':
      assertNoUnknownFlags(cmd, args);
      assertArgCount(cmd, args, 0, 'devflow logout');
      handleLogout();
      break;
    case 'demo':
      assertNoUnknownFlags(cmd, args);
      assertArgCount(cmd, args, 0, 'devflow demo');
      handleDemo();
      break;
    case 'help':
    case '--help':
    case '-h':
      printHelp();
      break;
    case '':
      printHelp();
      break;
    default:
      console.error(`${c.rose}Unknown command: ${command}${c.reset}`);
      console.error(`Run ${c.cyan}devflow help${c.reset} to see available commands.`);
      process.exit(1);
  }
}

main().catch((err) => {
  console.error(`\n${c.rose}Error: ${err.message}${c.reset}`);
  process.exit(1);
});
