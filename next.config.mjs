/** @type {import('next').NextConfig} */
const nextConfig = {
  allowedDevOrigins: ["127.0.0.1"],
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "streak-stats.demolab.com" },
      { protocol: "https", hostname: "github-readme-activity-graph.vercel.app" },
    ],
  },
  async redirects() {
    return [
      { source: "/github", destination: "https://github.com/sujanroydev", statusCode: 301 },
      { source: "/linkedin", destination: "https://linkedin.com/in/sujanroydev", statusCode: 301 },
      { source: "/facebook", destination: "https://facebook.com/sujanroydev", statusCode: 301 },
      { source: "/instagram", destination: "https://instagram.com/sujanroydev", statusCode: 301 },
      { source: "/knowlet", destination: "https://knowlet.in", statusCode: 301 },
    ];
  },
};

export default nextConfig;
