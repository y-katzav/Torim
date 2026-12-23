import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Allows `NEXT_DIST_DIR=.next-build npm run build` without disturbing a
  // running dev server's .next directory.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // Our own pages (mock card / payment done) are framed only by our app.
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
};

export default nextConfig;
