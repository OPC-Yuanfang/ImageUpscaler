import type { NextConfig } from 'next';
import type { SizeLimit } from 'next/dist/types';

const nextConfig: NextConfig = {
  output: process.env.DOCKER ? 'standalone' : undefined,
  reactStrictMode: false,
  pageExtensions: ['ts', 'tsx', 'md', 'mdx'],
  async redirects() {
    return [
      { source: '/free-image-upscaler', destination: '/', permanent: true },
      {
        source: '/how-it-works',
        destination: '/#how-it-works',
        permanent: true,
      },
    ];
  },
  // Next.js treats app-router folders starting with "_" as private and
  // generates no route for them, so the measurement endpoint now lives at
  // /api/shipsite-events; this rewrite keeps the external
  // /api/_site/events address the kit posts to working.
  async rewrites() {
    return [
      { source: '/api/_site/events', destination: '/api/shipsite-events' },
    ];
  },
  // Server Actions request body cap (framework default: 1MB). vinext applies
  // it to every multipart POST, including /api route handlers, so it gates
  // uploads too — keep >= the client ImageUploader maxSizeMB default (10MB).
  // Read at dev-server start / build time — restart or rebuild to apply.
  experimental: {
    serverActions: {
      bodySizeLimit: (process.env.SERVER_ACTIONS_BODY_SIZE_LIMIT ??
        '10mb') as SizeLimit,
    },
  },
};

export default nextConfig;
