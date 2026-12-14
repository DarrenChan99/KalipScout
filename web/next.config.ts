import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  devIndicators: false,
  // Old nav targets: Teams used to point at /explore, Album is hidden until real runs exist.
  async redirects() {
    return [
      { source: "/explore", destination: "/teams", permanent: false },
      { source: "/album", destination: "/events", permanent: false },
      { source: "/space/practice/:path*", destination: "/practice/:path*", permanent: true }, // spec 013 moved it to its own tab
    ];
  },
  partialPrefetching: true,
  turbopack: {
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
