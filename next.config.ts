import type { NextConfig } from 'next';
import { CURRENT_EVENT } from './lib/events';

const config: NextConfig = {
  devIndicators: false,
  // Temporary, so phones don't remember last party's address.
  redirects: async () => [
    { source: '/', destination: `/${CURRENT_EVENT}`, permanent: false },
    { source: '/host', destination: `/${CURRENT_EVENT}/host`, permanent: false },
  ],
  headers: async () => [{ source: '/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] }],
};

export default config;
