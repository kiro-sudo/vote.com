import type { Metadata } from 'next';
import { TrustPageContent } from '@/components/TrustPageContent';

export const metadata: Metadata = {
  title: 'Privacy Policy — Vote.com',
  description:
    'Read the Vote.com Privacy Policy explaining what information is collected, how Google Sign-In and Firebase Authentication work, and how to request account deletion.',
  openGraph: {
    title: 'Privacy Policy — Vote.com',
    description:
      'Read the Vote.com Privacy Policy explaining what information is collected, how Google Sign-In and Firebase Authentication work, and how to request account deletion.',
    type: 'website',
  },
};

export default function PrivacyPolicyPage() {
  return <TrustPageContent page="privacy" />;
}
