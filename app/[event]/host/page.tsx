import type { Metadata } from 'next';
import { Host } from '@/components/Host';

export const metadata: Metadata = { title: 'Remote' };

export default async function Page({ params }: { params: Promise<{ event: string }> }) {
  return <Host slug={(await params).event} />;
}
