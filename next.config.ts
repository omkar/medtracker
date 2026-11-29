import type { NextConfig } from "next";

// The domain schemas (src/lib/schemas) use explicit ".js" import specifiers
// (NodeNext/bundler style). tsc, Vitest and Turbopack all resolve those to the
// sibling ".ts" sources, so no bundler extension alias is needed.
const nextConfig: NextConfig = {
  reactStrictMode: true,
  allowedDevOrigins: ["127.0.0.1"],
  // /medications is the canonical list workspace.
  // Older links keep working; query strings such as ?added= pass through.
  redirects() {
    return [
      { source: "/", destination: "/medications", permanent: false },
      { source: "/home", destination: "/medications", permanent: false },
    ];
  },
};

export default nextConfig;
