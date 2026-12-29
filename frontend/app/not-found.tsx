import Link from 'next/link';

export const metadata = { title: 'Page not found — DevFlow' };

export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl px-6 py-20">
      <p className="font-mono text-sm text-zinc-500">404</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white">
        This page does not exist.
      </h1>
      <p className="mt-3 max-w-xl text-base leading-relaxed text-zinc-400">
        The link may be old, or the workspace, project, or issue it pointed to may
        have been deleted — or you may not be a member of it. DevFlow shows the
        same not-found result either way, so it does not reveal other people&apos;s work.
      </p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/dashboard"
          className="rounded-xl bg-white px-5 py-3 text-sm font-semibold text-zinc-950 transition-colors hover:bg-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          Go to dashboard
        </Link>
        <Link
          href="/"
          className="rounded-xl border border-white/[0.08] px-5 py-3 text-sm font-medium text-zinc-200 transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          Home
        </Link>
        <Link
          href="/help"
          className="rounded-xl border border-white/[0.08] px-5 py-3 text-sm font-medium text-zinc-200 transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          Help
        </Link>
      </div>
    </div>
  );
}
