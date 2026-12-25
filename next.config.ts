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
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
        ],
      },
    ];
  },
  poweredByHeader: false,
  serverExternalPackages: ['@resvg/resvg-js', 'exceljs'],
  outputFileTracingIncludes: {
    '/api/*': ['./public/brands/**/*', './public/fonts/almarai-bold.ttf'],
    '/api/workforce/business-card/download': ['./public/logo.png', './public/fonts/NotoSansArabic-Variable.ttf'],
  },
};

export default nextConfig;
