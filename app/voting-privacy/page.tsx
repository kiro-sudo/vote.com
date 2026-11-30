import type { Metadata } from 'next';
import { TrustPageContent } from '@/components/TrustPageContent';

export const metadata: Metadata = {
  title: 'How Voting Privacy Works — Vote.com',
  description:
    'Understand how Vote.com separates voter identity and eligibility checks from anonymous secret ballots and aggregate results.',
  openGraph: {
    title: 'How Voting Privacy Works — Vote.com',
    description:
      'Understand how Vote.com separates voter identity and eligibility checks from anonymous secret ballots and aggregate results.',
    type: 'website',
  },
};

export default function VotingPrivacyPage() {
  return <TrustPageContent page="voting-privacy" />;
}
