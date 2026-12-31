import type { CSSProperties } from 'react';
import { personById, type PlayerId, type Theme } from '@/lib/events';
import type { Photos } from '@/lib/store';

export const tint = (id: PlayerId) => ({ '--c': personById[id].colour }) as CSSProperties;

export function Face({ id, photos, className = '' }: { id: PlayerId; photos: Photos; className?: string }) {
  return (
    <span className={`face ${className}`} style={tint(id)}>
      {photos[id] ? <img src={photos[id]} alt="" /> : <b>{personById[id].name[0]}</b>}
    </span>
  );
}

/** What everyone is playing for. */
export function Trophy({ theme, big = false }: { theme: Theme; big?: boolean }) {
  return theme === 'midnight' ? <Glitterball big={big} /> : <Belt big={big} />;
}

function Belt({ big }: { big: boolean }) {
  const star = 'm100 22 8 17 19 2-14 13 4 19-17-9-17 9 4-19-14-13 19-2z';
  return (
    <svg className={`trophy ${big ? 'trophy-big' : ''}`} viewBox="0 0 200 100" aria-hidden="true">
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

const TILES = ['#8f9cf0', '#c9d0ff', '#ffffff', '#ff8fb6', '#aab5f7', '#7fe3ff', '#dfe3ff', '#ffd45e', '#97a4f4'];
// Rows of mirror tiles that narrow towards the edges, as they would round a ball.
const EDGES = [-1, -0.92, -0.72, -0.4, 0, 0.4, 0.72, 0.92, 1].map((x) => x * 45);

function Glitterball({ big }: { big: boolean }) {
  return (
    <svg className={`trophy ${big ? 'trophy-big' : ''}`} viewBox="0 0 200 100" aria-hidden="true">
      <g stroke="#070b2b" strokeWidth="3" strokeLinejoin="round">
        <path d="M4 30h70v42H4l12-21z" fill="#e0256b" />
        <path d="M196 30h-70v42h70l-12-21z" fill="#e0256b" />
      </g>
      <text x="37" y="63" textAnchor="middle" className="ball-text">
        20
      </text>
      <text x="163" y="63" textAnchor="middle" className="ball-text">
        27
      </text>
      <clipPath id="ball">
        <circle cx="100" cy="50" r="45" />
      </clipPath>
      <g clipPath="url(#ball)" stroke="#2c3590" strokeWidth="1.4">
        {EDGES.slice(1).flatMap((bottom, row) =>
          EDGES.slice(1).map((right, col) => (
            <rect
              key={`${row}-${col}`}
              x={100 + EDGES[col]}
              y={50 + EDGES[row]}
              width={right - EDGES[col]}
              height={bottom - EDGES[row]}
              fill={TILES[(row * 5 + col * 7 + row * col) % TILES.length]}
            />
          )),
        )}
      </g>
      <circle cx="100" cy="50" r="45" fill="none" stroke="#070b2b" strokeWidth="4" />
      <path className="glint" d="m78 18 3.500 10.500L92 32l-10.500 3.500L78 46l-3.500-10.500L64 32l10.500-3.500z" fill="#fff" stroke="#070b2b" strokeWidth="1.5" />
    </svg>
  );
}
