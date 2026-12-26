import type { Metadata } from 'next';
import { Host } from '@/components/Host';

export const metadata: Metadata = { title: 'Bout remote' };

export default function Page() {
  return <Host />;
}
