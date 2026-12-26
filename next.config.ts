import type { NextConfig } from 'next';

const config: NextConfig = {
  devIndicators: false,
  headers: async () => [{ source: '/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] }],
};

export default config;
