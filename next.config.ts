import type { NextConfig } from "next";

const config: NextConfig = {
  outputFileTracingIncludes: { "/**": ["./data/guides/**"] },
};
export default config;
