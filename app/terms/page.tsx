import type { Metadata } from 'next';
import { TrustPageContent } from '@/components/TrustPageContent';

export const metadata: Metadata = {
  title: 'Terms of Service — Vote.com',
  description:
    'Read the Vote.com Terms of Service covering voter eligibility, secret ballot integrity, prohibited conduct, and platform administration.',
  openGraph: {
    title: 'Terms of Service — Vote.com',
    description:
      'Read the Vote.com Terms of Service covering voter eligibility, secret ballot integrity, prohibited conduct, and platform administration.',
    type: 'website',
  },
};

export default function TermsOfServicePage() {
  return <TrustPageContent page="terms" />;
}
