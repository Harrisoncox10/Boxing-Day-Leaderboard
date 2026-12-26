import type { CSSProperties } from 'react';
import { playerById, type PlayerId } from '@/lib/game';
import type { Photos } from '@/lib/store';

export function Face({ id, photos, className = '' }: { id: PlayerId; photos: Photos; className?: string }) {
  const p = playerById[id];
  return (
    <span className={`face ${className}`} style={{ '--c': p.colour } as CSSProperties}>
      {photos[id] ? <img src={photos[id]} alt="" /> : <b>{p.name[0]}</b>}
    </span>
  );
}

/** The championship belt. */
export function Belt({ className = '' }: { className?: string }) {
  const star = 'm100 22 8 17 19 2-14 13 4 19-17-9-17 9 4-19-14-13 19-2z';
  return (
    <svg className={`belt ${className}`} viewBox="0 0 200 100" aria-hidden="true">
      <g stroke="#17201c" strokeWidth="3" strokeLinejoin="round">
        <path d="M4 32q50 12 96 12t96-12v36q-50 12-96 12T4 68z" fill="#8a5326" />
        <circle cx="35" cy="54" r="15" fill="#ffc928" />
        <circle cx="165" cy="54" r="15" fill="#ffc928" />
        <circle cx="35" cy="54" r="7" fill="#e4322b" />
        <circle cx="165" cy="54" r="7" fill="#e4322b" />
        <circle cx="100" cy="50" r="46" fill="#ffc928" />
        <circle cx="100" cy="50" r="36" fill="#fff3d6" />
        <path d={star} fill="#e4322b" transform="translate(28 11) scale(.72)" />
      </g>
      <text x="100" y="74" textAnchor="middle" className="belt-text">
        BOXING DAY
      </text>
    </svg>
  );
}
