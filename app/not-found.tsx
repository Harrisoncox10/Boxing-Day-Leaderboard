import { EVENTS } from '@/lib/events';

export default function NotFound() {
  return (
    <main className="lost">
      <h1>No party here</h1>
      {EVENTS.map((e) => (
        <a key={e.slug} href={`/${e.slug}`}>
          {e.name}
        </a>
      ))}
    </main>
  );
}
