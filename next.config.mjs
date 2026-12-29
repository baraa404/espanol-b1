/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static export: Cloudflare Pages serves plain files, same as the old Vite build.
  output: "export",
  // Keep Cloudflare Pages' configured output directory (dist).
  distDir: "dist",
  trailingSlash: false,
  reactStrictMode: false,
  agentRules: false,
  images: { unoptimized: true },
};

export default nextConfig;
