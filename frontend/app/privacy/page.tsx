import Link from 'next/link';

export const metadata = {
  title: 'Privacy — DevFlow',
  description: 'What DevFlow stores, where it stores it, and the honest limits.',
};

const linkCls =
  'text-zinc-200 underline decoration-white/25 underline-offset-4 transition-colors hover:text-white';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-white/[0.08] py-7">
      <h2 className="text-lg font-semibold text-white">{title}</h2>
      <div className="mt-3 space-y-3 text-base leading-relaxed text-zinc-400">{children}</div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-14">
      <h1 className="text-3xl font-semibold tracking-tight text-white">Privacy</h1>
      <p className="mt-3 text-base leading-relaxed text-zinc-400">
        DevFlow is a small personal project, not a company with a privacy team. This
        page says plainly what it stores and what it cannot do yet. If anything here
        is unclear, ask before trusting it with sensitive work — see{' '}
        <Link href="/help" className={linkCls}>Help</Link> for contact details.
      </p>

      <div className="mt-4">
        <Section title="What a real account stores">
          <p>
            Your email address, display name, optional avatar image URL, and a
            BCrypt hash of your password (never the password itself), plus the
            workspaces, projects, issues, comments, and labels you create or are
            added to. Workspace members can see each other&apos;s name and email,
            and the issues and comments in workspaces they belong to. People
            outside a workspace cannot see its contents; requests for workspaces
            you are not a member of return the same not-found result as ones that
            do not exist.
          </p>
        </Section>

        <Section title="Email is not verified, and there is no password-reset email">
          <p>
            Registration does not verify that you own the email address you sign
            up with, and DevFlow sends no email at all — no verification, no
            invites, and <strong className="text-zinc-200">no password-reset email</strong>.
            If you are signed in, you can change your password in{' '}
            <Link href="/settings" className={linkCls}>Settings</Link> by entering
            your current one. If you forget it while signed out everywhere, there
            is no self-service recovery. Use an email you control, check it for
            typos, and keep the password somewhere safe.
          </p>
        </Section>

        <Section title="Your session token lives in this browser">
          <p>
            After sign-in, a token (valid up to 24 hours) is kept in your
            browser&apos;s local storage so the app can call the API. It is never
            shown on screen. Signing out discards it on this browser and clears
            DevFlow&apos;s other local data, but the token itself is not revoked
            on the server and stays valid until it expires — changing your
            password does not revoke tokens already issued either. Anyone with
            access to your unlocked browser profile could use a live session, so
            sign out on shared computers.
          </p>
        </Section>

        <Section title="The demo sandbox never leaves your browser">
          <p>
            Demo data — sample workspaces, projects, and anything you change in
            the sandbox — is stored only in this browser and is not sent to the
            server or shared with anyone. It is lost when browser storage is
            cleared or the sandbox is reset. A few other things are also
            browser-only: outgoing Discord/Slack webhook settings, notification
            and custom-view preferences, help-checklist ticks, and archived-project
            marks (archiving hides a project in this browser only; it does not
            change anything on the server or for your team). Signing out clears
            these local items.
          </p>
        </Section>

        <Section title="GitHub is one-way">
          <p>
            If a workspace admin connects a GitHub repository to a project,
            DevFlow reads recent commits from GitHub and receives webhook
            deliveries from that repo; a commit or merged PR that says
            &ldquo;fixes DEV-1&rdquo; closes that issue and records the commit/PR
            title, author name, and link on it. DevFlow never writes back to
            GitHub. Connecting a repo only proves it exists and is public — it
            does not prove the admin owns it — so only connect repos your team
            actually uses.
          </p>
        </Section>

        <Section title="Hosting">
          <p>
            The hosted copy runs on free tiers (frontend on Vercel, backend on
            Render, database on a hosted PostgreSQL service). Those providers
            process your requests and keep their own operational logs under their
            own policies, and free-tier hosting can be slow to wake up after idle
            time. There is no uptime guarantee; do not keep the only copy of
            anything important here.
          </p>
        </Section>

        <Section title="Export and deletion">
          <p>
            Signed-in users can download a JSON export of their profile,
            workspaces, projects, issues, comments, and labels from{' '}
            <Link href="/settings" className={linkCls}>Settings</Link>. The export
            never includes your password or session token.
          </p>
          <p>
            Workspace owners can delete a whole workspace, and owners/admins can
            delete projects and issues, from inside the app; deletion is
            permanent. There is no self-service &ldquo;delete my account&rdquo;
            button yet — to have an account and its data removed, email{' '}
            <a href="mailto:sanjaykamal1908@gmail.com" className={linkCls}>
              sanjaykamal1908@gmail.com
            </a>{' '}
            from the account&apos;s email address. Because email ownership is not
            verified at sign-up, removal may need extra confirmation.
          </p>
        </Section>
      </div>

      <p className="border-t border-white/[0.08] pt-7 text-sm text-zinc-500">
        See also the <Link href="/terms" className={linkCls}>Terms</Link>.
      </p>
    </div>
  );
}
