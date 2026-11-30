import type { Metadata } from 'next';
import { TrustPageContent } from '@/components/TrustPageContent';

export const metadata: Metadata = {
  title: 'About Vote.com — Online Voting Platform',
  description:
    'Learn what Vote.com is, why it exists, what bilingual voting services it provides, and how the platform is operated.',
  openGraph: {
    title: 'About Vote.com — Online Voting Platform',
    description:
      'Learn what Vote.com is, why it exists, what bilingual voting services it provides, and how the platform is operated.',
    type: 'website',
  },
};

export default function AboutPage() {
  return <TrustPageContent page="about" />;
}
