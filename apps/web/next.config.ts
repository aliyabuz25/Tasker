import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "export",
  images: { unoptimized: true },
  agentRules: false,
  devIndicators: false,
} as NextConfig;

export default nextConfig;
