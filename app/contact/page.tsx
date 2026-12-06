import type { Metadata } from 'next';
import { TrustPageContent } from '@/components/TrustPageContent';

export const metadata: Metadata = {
  title: 'Contact & Support — Vote.com',
  description:
    'Contact the Vote.com platform administrator on Telegram for account support, email verification help, or data deletion requests.',
  openGraph: {
    title: 'Contact & Support — Vote.com',
    description:
      'Contact the Vote.com platform administrator on Telegram for account support, email verification help, or data deletion requests.',
    type: 'website',
  },
};

export default function ContactPage() {
  return <TrustPageContent page="contact" />;
}
