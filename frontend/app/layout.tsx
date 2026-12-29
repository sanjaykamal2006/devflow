import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/lib/auth-context';
import { Navbar } from '@/components/Navbar';
import { CommandPalette } from '@/components/CommandPalette';
import { RouteGuard } from '@/components/RouteGuard';
import { Toaster } from 'sonner';

const inter = Inter({ subsets: ['latin'], variable: '--font-sans' });
const jetbrains = JetBrains_Mono({ subsets: ['latin'], variable: '--font-mono' });

export const metadata: Metadata = {
  // Absolute base so OG/icon URLs resolve to the real deployment,
  // not localhost, when shared.
  metadataBase: new URL('https://devflow-eight-beta.vercel.app'),
  title: 'DevFlow - Developer Workspace',
  description: 'A small issue tracker for solo developers and small teams.',
  icons: {
    // Tracked PNG only: public/icon.svg and public/og.png exist in the
    // local tree but are not tracked/pushed, and Apple touch icons must
    // be PNG anyway (iOS ignores SVG there).
    icon: [{ url: '/icon.png', type: 'image/png', sizes: '512x512' }],
    shortcut: '/icon.png',
    apple: [{ url: '/apple-touch-icon.png', type: 'image/png', sizes: '180x180' }],
  },
  openGraph: {
    title: 'DevFlow - Developer Workspace',
    description: 'A small issue tracker for solo developers and small teams.',
    url: '/',
    siteName: 'DevFlow',
    type: 'website',
    // Tracked PNG (512x512); see note above on untracked og.png.
    images: [{ url: '/icon.png', width: 512, height: 512, alt: 'DevFlow' }],
  },
  twitter: {
    card: 'summary',
    title: 'DevFlow - Developer Workspace',
    description: 'A small issue tracker for solo developers and small teams.',
    images: ['/icon.png'],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className={`${inter.variable} ${jetbrains.variable} font-sans bg-[#09090b] text-zinc-100 antialiased min-h-screen flex flex-col selection:bg-white/20 selection:text-white`}>
        <AuthProvider>
          <Navbar />
          <CommandPalette />
          <Toaster
            theme="dark"
            position="top-right"
            toastOptions={{
              className: 'bg-[#101012] border border-white/[0.08] text-zinc-100 rounded-lg text-xs',
            }}
            closeButton
          />
          <main className="flex-1"><RouteGuard>{children}</RouteGuard></main>
        </AuthProvider>
      </body>
    </html>
  );
}
