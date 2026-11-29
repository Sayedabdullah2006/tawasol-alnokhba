import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [
      {
        source: '/:path*',
        has: [{ type: 'host', value: 'www\\.nukhba\\.media' }],
        destination: 'https://nukhba.media/:path*',
        permanent: true,
      },
    ];
  },
  serverExternalPackages: ['@resvg/resvg-js'],
  outputFileTracingIncludes: {
    '/api/*': ['./public/brands/**/*', './public/fonts/almarai-bold.ttf'],
    '/api/workforce/business-card/download': ['./public/logo.png', './public/fonts/NotoSansArabic-Variable.ttf'],
  },
};

export default nextConfig;
