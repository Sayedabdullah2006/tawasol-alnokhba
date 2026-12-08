import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingIncludes: {
    '/api/*': ['./public/brands/**/*', './public/fonts/almarai-bold.ttf'],
  },
  // Only the Saudi Docker build opts into a standalone artifact.
  ...(process.env.SELF_HOSTED_BUILD === "1"
    ? { output: "standalone" as const, deploymentId: process.env.DEPLOYMENT_ID }
    : {}),
};

export default nextConfig;
