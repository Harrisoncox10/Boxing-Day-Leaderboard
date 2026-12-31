import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { EVENTS, eventBySlug } from '@/lib/events';

type Props = { params: Promise<{ event: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => EVENTS.map((e) => ({ event: e.slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const event = eventBySlug((await params).event);
  if (!event) return {};
  const title = event.copy.title.join(' ');
  return { title: { default: title, template: `%s · ${title}` }, icons: `/icons/${event.slug}.svg` };
}

export async function generateViewport({ params }: Props): Promise<Viewport> {
  return { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: eventBySlug((await params).event)?.themeColour };
}

export default function EventLayout({ children }: { children: ReactNode }) {
  return children;
}
