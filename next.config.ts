import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Produces .next/standalone with only the traced runtime dependencies, which
  // keeps the Railway image small and deploys fast.
  output: 'standalone',
  // Generated visualizations and uploads are served through /api/files/*, so no
  // remote image hosts are required. Keep this list empty until a remote object
  // store (S3 / Supabase Storage) is wired into StorageProvider.
  images: {
    remotePatterns: [],
  },
};

export default nextConfig;
