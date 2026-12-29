import type { Metadata } from 'next';
import { Cormorant_Garamond, DM_Sans } from 'next/font/google';
import './globals.css';
import './typography.css';

const editorial = Cormorant_Garamond({
  subsets: ['latin'], weight: ['500', '600'], style: ['normal', 'italic'],
  variable: '--font-editorial', display: 'swap',
});
const text = DM_Sans({ subsets: ['latin'], variable: '--font-text', display: 'swap' });

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="pt-PT" className={`${editorial.variable} ${text.variable}`}>
    <body>{children}</body>
  </html>;
}
