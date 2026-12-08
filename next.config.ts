import type { NextConfig } from "next";

const config: NextConfig = {
  outputFileTracingIncludes: { "/**": ["./data/guides/**"] },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"] },
    },
  },
};
export default config;
