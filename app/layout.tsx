import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@fontsource/bowlby-one/latin-400.css';
import '@fontsource/limelight/latin-400.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'Party leaderboard',
  description: 'Family games leaderboard',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB">
      <body>{children}</body>
    </html>
  );
}
