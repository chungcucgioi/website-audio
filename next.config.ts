import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async redirects() {
    return [{ source: "/bxh/:path*", destination: "/thu-vien", permanent: true }];
  },
};

export default nextConfig;
