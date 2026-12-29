import Link from 'next/link';

export const metadata = {
  title: 'Terms — DevFlow',
  description: 'Plain terms for using DevFlow, including its honest limits.',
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

export default function TermsPage() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-14">
      <h1 className="text-3xl font-semibold tracking-tight text-white">Terms</h1>
      <p className="mt-3 text-base leading-relaxed text-zinc-400">
        DevFlow is a free personal project by Sanjay Kamal S. These terms are
        written plainly, including the parts that are not finished. Using DevFlow
        means accepting them; if the limits below do not work for you, do not put
        important work here.
      </p>

      <div className="mt-4">
        <Section title="What DevFlow is">
          <p>
            A small issue tracker: workspaces, projects, issues on a board or in a
            list, comments, labels, and one-way GitHub automation (commits/PRs can
            close issues; DevFlow never writes back to GitHub). The demo sandbox
            runs entirely in your browser and is for trying the UI, not for
            tracking real work.
          </p>
        </Section>

        <Section title="No guarantee it will be up, fast, or unchanged">
          <p>
            DevFlow runs on free-tier hosting. The backend sleeps when idle, so
            the first request can take up to a minute, and the service may be
            slow, unavailable, changed, or shut down without notice. There is no
            service-level agreement and no support commitment. Keep your own copy
            of anything you cannot afford to lose —{' '}
            <Link href="/settings" className={linkCls}>Settings</Link> has a JSON
            data export.
          </p>
        </Section>

        <Section title="Your account and password">
          <p>
            Register with an email you control and check it for typos: email
            ownership is not verified, DevFlow sends no email, and there is{' '}
            <strong className="text-zinc-200">no password-reset email</strong>. If
            you forget your password while signed out, there is no self-service
            way back in. You are responsible for activity under your account, so
            keep your password to yourself and sign out on shared computers.
          </p>
        </Section>

        <Section title="Your content">
          <p>
            The workspaces, projects, issues, and comments you create are yours.
            You give DevFlow permission to store and display them to the members
            of the relevant workspace, and to process them as described in the{' '}
            <Link href="/privacy" className={linkCls}>Privacy</Link> page — that
            is all. Do not put other people&apos;s private information, secrets,
            or anything unlawful into DevFlow. Workspace owners/admins can delete
            projects and issues, and owners can delete a whole workspace;
            deletion is permanent and there is no undo or trash.
          </p>
        </Section>

        <Section title="Acceptable use">
          <p>
            Do not try to break into other people&apos;s workspaces, probe or
            overload the service, connect GitHub repositories or webhooks you have
            no right to use, or use DevFlow to harass anyone or break the law.
            Accounts or workspaces that do this may be removed without notice.
          </p>
        </Section>

        <Section title="As-is, no warranty">
          <p>
            DevFlow is provided &ldquo;as is&rdquo;, without warranty of any kind.
            To the extent the law allows, its author is not liable for lost data,
            downtime, or other damage from using it. The source code is separately
            available under the MIT licence in the GitHub repository; that licence
            covers the code, not this hosted copy.
          </p>
        </Section>

        <Section title="Changes and contact">
          <p>
            These terms may change as DevFlow changes; the current version is the
            one on this page. Questions: email{' '}
            <a href="mailto:sanjaykamal1908@gmail.com" className={linkCls}>
              sanjaykamal1908@gmail.com
            </a>{' '}
            or see <Link href="/help" className={linkCls}>Help</Link>.
          </p>
        </Section>
      </div>
    </div>
  );
}
