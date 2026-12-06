import type { Metadata } from 'next';
import {
  Atkinson_Hyperlegible,
  Hubot_Sans,
  JetBrains_Mono,
  Lexend_Deca,
  Noto_Sans_Myanmar,
  Nunito,
} from 'next/font/google';
import './globals.css';

const hubotSans = Hubot_Sans({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-display',
  display: 'swap',
});

const nunito = Nunito({
  subsets: ['latin'],
  weight: ['600', '700'],
  variable: '--font-display-fallback',
  display: 'swap',
});

const atkinsonHyperlegible = Atkinson_Hyperlegible({
  subsets: ['latin'],
  weight: ['400', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const lexendDeca = Lexend_Deca({
  subsets: ['latin'],
  weight: ['400', '600'],
  variable: '--font-reading',
  display: 'swap',
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-mono',
  display: 'swap',
});

const notoMyanmar = Noto_Sans_Myanmar({
  subsets: ['myanmar'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-myanmar',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Vote.com — Secure Bilingual Online Voting Platform',
  description:
    'Secure, bilingual online voting platform with secret ballot privacy and granular role-based administration.',
  icons: {
    icon: '/votecom-logo.webp',
    apple: '/votecom-logo.webp',
  },
  openGraph: {
    title: 'Vote.com — Secure Bilingual Online Voting Platform',
    description:
      'Secure, bilingual online voting platform with secret ballot privacy and granular role-based administration.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Vote.com — Secure Bilingual Online Voting Platform',
    description:
      'Secure, bilingual online voting platform with secret ballot privacy and granular role-based administration.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${hubotSans.variable} ${nunito.variable} ${atkinsonHyperlegible.variable} ${lexendDeca.variable} ${jetbrainsMono.variable} ${notoMyanmar.variable}`}
    >
      <body
        suppressHydrationWarning
        className="bg-[#FFFFFF] text-[#0F172A] antialiased selection:bg-[#DBEAFE] selection:text-[#0F172A]"
      >
        {children}
      </body>
    </html>
  );
}
