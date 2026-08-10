import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'ProductionVision AI',
  description:
    'Turn an empty venue photograph into a client-ready event production concept in minutes.',
};

export const viewport: Viewport = {
  themeColor: '#0a0b0d',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-ink text-text antialiased">{children}</body>
    </html>
  );
}
