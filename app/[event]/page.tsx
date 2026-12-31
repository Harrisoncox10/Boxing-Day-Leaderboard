import { Tv } from '@/components/Tv';

export default async function Page({ params }: { params: Promise<{ event: string }> }) {
  return <Tv slug={(await params).event} />;
}
