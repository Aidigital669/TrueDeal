import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingExcludes: {
    "*": [
      "./scratch/**",
      "./scraper/**",
      "./migrations/**",
      "./prisma/mongodb-backup.json",
      "./test_*.ts",
      "./wipe_atlas.cjs",
    ],
  },
  serverExternalPackages: [
    "mongodb",
    "@crawlee/cheerio",
    "@crawlee/core",
    "crawlee",
    "@napi-rs/canvas",
    "pdf-parse",
    "pdfjs-dist",
    "pg"
  ],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },
    ],
  },
  experimental: {
    serverActions: {
      bodySizeLimit: "200mb"
    }
  }
};

export default nextConfig;
