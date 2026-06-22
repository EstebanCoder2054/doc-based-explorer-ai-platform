import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["shared"],
  allowedDevOrigins: ["127.0.2.2"],
};

export default nextConfig;
