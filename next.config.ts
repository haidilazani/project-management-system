import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // The code checker's parser looks for optional add-ons that aren't installed, which a bundle can't skip.
  serverExternalPackages: ["@typescript-eslint/parser"],
  experimental: {
    // A whole-project upload sends its list of up to 5000 paths and hashes (the files go straight to storage).
    serverActions: { bodySizeLimit: "4mb" },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
