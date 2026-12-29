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
  metadataBase: new URL('https://devflow.devs.li'),
  title: 'DevFlow - Developer Workspace',
  description: 'A small issue tracker for solo developers and small teams.',
  icons: {
    // New logo (white D flow loop on black). Version query busts the
    // browser favicon cache, which otherwise keeps the old tab icon.
    icon: [{ url: '/icon.svg?v=2', type: 'image/svg+xml', sizes: 'any' }],
    shortcut: '/icon.svg?v=2',
    apple: [{ url: '/icon.svg?v=2', type: 'image/svg+xml' }],
  },
  openGraph: {
    title: 'DevFlow - Developer Workspace',
    description: 'A small issue tracker for solo developers and small teams.',
    url: '/',
    siteName: 'DevFlow',
    type: 'website',
    images: [{ url: '/icon.svg?v=2', width: 512, height: 512, alt: 'DevFlow' }],
  },
  twitter: {
    card: 'summary',
    title: 'DevFlow - Developer Workspace',
    description: 'A small issue tracker for solo developers and small teams.',
    images: ['/icon.svg?v=2'],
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
            position="bottom-right"
            toastOptions={{
              className: 'bg-[#101012] border border-white/[0.08] text-zinc-100 rounded-xl text-sm',
            }}
            closeButton
          />
          <main className="flex-1"><RouteGuard>{children}</RouteGuard></main>
        </AuthProvider>
      </body>
    </html>
  );
}
