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
