import type { Metadata } from 'next';
import { TrustPageContent } from '@/components/TrustPageContent';

export const metadata: Metadata = {
  title: 'User Guide — Vote.com',
  description:
    'Learn how to register and cast your vote securely on Vote.com.',
  openGraph: {
    title: 'User Guide — Vote.com',
    description:
      'Learn how to register and cast your vote securely on Vote.com.',
    type: 'website',
  },
};

export default function UserGuidePage() {
  return <TrustPageContent page="user-guide" />;
}
