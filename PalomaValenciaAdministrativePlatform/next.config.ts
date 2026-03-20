import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    formats: ["image/webp", "image/avif"],
    minimumCacheTTL: 60 * 60 * 24 * 30,
    remotePatterns: [
      {
        protocol: "https",
        hostname: "drive.google.com",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
      {
        protocol: "https",
        hostname: "*.googleusercontent.com",
      },
    ],
  },
  compress: true,
  async rewrites() {
    const palomaOsUrl = process.env.PALOMA_OS_URL || "http://localhost:8000";
    return [
      // PalomaOS iframe page
      { source: "/paloma-os/embed", destination: `${palomaOsUrl}/` },
      // PalomaOS API routes (Next.js route handlers like /api/auth take priority over rewrites)
      { source: "/api/agents", destination: `${palomaOsUrl}/api/agents` },
      { source: "/api/chat", destination: `${palomaOsUrl}/api/chat` },
      { source: "/api/chat/stream", destination: `${palomaOsUrl}/api/chat/stream` },
      { source: "/api/memory", destination: `${palomaOsUrl}/api/memory` },
      { source: "/api/memory/:path*", destination: `${palomaOsUrl}/api/memory/:path*` },
      // Conversations API
      { source: "/api/conversations", destination: `${palomaOsUrl}/api/conversations` },
      { source: "/api/conversations/:path*", destination: `${palomaOsUrl}/api/conversations/:path*` },
      // Reports API
      { source: "/api/reports", destination: `${palomaOsUrl}/api/reports` },
      { source: "/api/reports/:path*", destination: `${palomaOsUrl}/api/reports/:path*` },
      // Alerts API
      { source: "/api/alerts", destination: `${palomaOsUrl}/api/alerts` },
      { source: "/api/alerts/:path*", destination: `${palomaOsUrl}/api/alerts/:path*` },
      // WhatsApp (PalomaOS backend endpoints)
      { source: "/api/whatsapp/webhook", destination: `${palomaOsUrl}/api/whatsapp/webhook` },
      { source: "/api/whatsapp/inbound", destination: `${palomaOsUrl}/api/whatsapp/inbound` },
      { source: "/api/whatsapp/alerts", destination: `${palomaOsUrl}/api/whatsapp/alerts` },
      { source: "/api/whatsapp/alerts/history", destination: `${palomaOsUrl}/api/whatsapp/alerts/history` },
      { source: "/api/whatsapp/audit", destination: `${palomaOsUrl}/api/whatsapp/audit` },
      { source: "/api/whatsapp/monitor", destination: `${palomaOsUrl}/api/whatsapp/monitor` },
      { source: "/api/whatsapp/monitor/:path*", destination: `${palomaOsUrl}/api/whatsapp/monitor/:path*` },
      { source: "/api/whatsapp/chatbot/:path*", destination: `${palomaOsUrl}/api/whatsapp/chatbot/:path*` },
      { source: "/api/whatsapp/polls/results/:path*", destination: `${palomaOsUrl}/api/whatsapp/polls/results/:path*` },
      { source: "/api/whatsapp/qr/:path*", destination: `${palomaOsUrl}/api/whatsapp/qr/:path*` },
      // Territorial (mapa)
      { source: "/territorio/embed", destination: `${palomaOsUrl}/territorial` },
      { source: "/api/territorial/data", destination: `${palomaOsUrl}/api/territorial/data` },
      // Health check
      { source: "/health", destination: `${palomaOsUrl}/health` },
      // Static files (CSS, JS) referenced as absolute paths inside the iframe
      { source: "/static/:path*", destination: `${palomaOsUrl}/static/:path*` },
    ];
  },
};

export default nextConfig;
