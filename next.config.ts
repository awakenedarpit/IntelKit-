import type { NextConfig } from 'next';
import path from 'path';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  outputFileTracingRoot: path.resolve(__dirname),
  serverExternalPackages: ['pdf-parse', 'pdfjs-dist'],
};

export default nextConfig;
