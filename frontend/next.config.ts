import type { NextConfig } from "next";

// When BUILD_TARGET=capacitor we produce a fully static SPA bundle in `out/`
// that Capacitor can wrap into an iOS / Android binary. In that mode there is
// no Node server at runtime, so:
//   - rewrites() must be empty (server-only feature, ignored in export)
//   - next/image must be unoptimized (no image optimizer at runtime)
//   - API routes & middleware are not executed (must be migrated — see
//     CAPACITOR_MIGRATION.md at the repo root)
// In any other mode (dev, normal `next build`) behavior stays exactly as
// before so the existing web deployment is unaffected.
const isCapacitorBuild = process.env.BUILD_TARGET === "capacitor";

const nextConfig: NextConfig = {
  output: isCapacitorBuild ? "export" : "standalone",
  trailingSlash: isCapacitorBuild ? true : undefined,
  // TypeScript se valida fuera del build (npm run lint / tsc --noEmit) porque
  // el worker que Next.js usa para typechecking durante `next build` consume
  // mucha RAM extra y en VPS pequeños se queda sin memoria (SIGKILL). El
  // build sigue siendo seguro: si el código compila, sirve. Los errores de
  // tipo se atrapan en CI / pre-deploy con tsc directamente.
  typescript: {
    ignoreBuildErrors: true,
  },
  // --- Optimizaciones de build/bundle (VPS pipe-ia.com con poca RAM) ---
  // 1) Tree-shaking agresivo de barrels pesados: reduce memoria de build Y
  //    tamaño de bundle. Crítico aquí: lucide-react tiene 404 imports y recharts 25.
  experimental: {
    optimizePackageImports: ["recharts", "lucide-react", "framer-motion", "react-markdown"],
  },
  // 2) Sin source maps de navegador en prod (no se sirven al usuario igualmente).
  productionBrowserSourceMaps: false,
  // 3) Sin source maps de SERVIDOR en el build de prod: es el paso que más
  //    memoria/tiempo consume y la causa principal de los OOM al construir en
  //    este VPS. (Verificado: `next build` usa webpack, no Turbopack.)
  webpack: (config, { dev }) => {
    if (!dev) config.devtool = false;
    return config;
  },
  images: {
    unoptimized: isCapacitorBuild,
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
    // Rewrites are a server feature and are ignored by `output: "export"`.
    // Skip them entirely in the Capacitor build to avoid Next.js warnings.
    if (isCapacitorBuild) return [];
    const palomaOsUrl = process.env.PALOMA_OS_URL || "http://localhost:8000";
    return [
      // Condor AI API routes (Next.js route handlers like /api/auth take priority over rewrites)
      { source: "/api/agents", destination: `${palomaOsUrl}/api/agents` },
      { source: "/api/chat", destination: `${palomaOsUrl}/api/chat` },
      { source: "/api/chat/stream", destination: `${palomaOsUrl}/api/chat/stream` },
      { source: "/api/chat/orchestrator/stream", destination: `${palomaOsUrl}/api/chat/orchestrator/stream` },
      { source: "/api/chat/orchestrator/jobs", destination: `${palomaOsUrl}/api/chat/orchestrator/jobs` },
      { source: "/api/chat/orchestrator/jobs/:path*", destination: `${palomaOsUrl}/api/chat/orchestrator/jobs/:path*` },
      { source: "/api/chat/astrology/stream", destination: `${palomaOsUrl}/api/chat/astrology/stream` },
      { source: "/api/chat/upload", destination: `${palomaOsUrl}/api/chat/upload` },
      { source: "/api/chat/uploads/:path*", destination: `${palomaOsUrl}/api/chat/uploads/:path*` },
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
      // WhatsApp (Condor AI backend endpoints)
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
      // Monitor Proactivo
      { source: "/api/monitor/status", destination: `${palomaOsUrl}/api/monitor/status` },
      { source: "/api/monitor/items", destination: `${palomaOsUrl}/api/monitor/items` },
      { source: "/api/monitor/alerts", destination: `${palomaOsUrl}/api/monitor/alerts` },
      { source: "/api/monitor/alerts/:path*", destination: `${palomaOsUrl}/api/monitor/alerts/:path*` },
      // Campaign Calendar API + Custom Events
      { source: "/api/calendar", destination: `${palomaOsUrl}/api/calendar` },
      { source: "/api/calendar/events", destination: `${palomaOsUrl}/api/calendar/events` },
      { source: "/api/calendar/events/:path*", destination: `${palomaOsUrl}/api/calendar/events/:path*` },
      { source: "/api/calendar/:path*", destination: `${palomaOsUrl}/api/calendar/:path*` },
      // Compliance API
      { source: "/api/compliance/:path*", destination: `${palomaOsUrl}/api/compliance/:path*` },
      // Daily Brief API
      { source: "/api/briefs", destination: `${palomaOsUrl}/api/briefs` },
      { source: "/api/briefs/:path*", destination: `${palomaOsUrl}/api/briefs/:path*` },
      // Brief Subscribers API
      { source: "/api/brief-subscribers", destination: `${palomaOsUrl}/api/brief-subscribers` },
      { source: "/api/brief-subscribers/:path*", destination: `${palomaOsUrl}/api/brief-subscribers/:path*` },
      // Telegram Bot API
      { source: "/api/telegram/:path*", destination: `${palomaOsUrl}/api/telegram/:path*` },
      // Political Profiling API
      { source: "/api/profile/:path*", destination: `${palomaOsUrl}/api/profile/:path*` },
      { source: "/api/profiles/:path*", destination: `${palomaOsUrl}/api/profiles/:path*` },
      // Territorial (mapa)
      { source: "/territorio/embed", destination: `${palomaOsUrl}/territorial` },
      { source: "/api/territorial/data", destination: `${palomaOsUrl}/api/territorial/data` },
      // Orchestrator Telemetry (Centro Neural)
      { source: "/api/orchestrator/stream", destination: `${palomaOsUrl}/api/orchestrator/stream` },
      { source: "/api/orchestrator/stats", destination: `${palomaOsUrl}/api/orchestrator/stats` },
      // Activity Log API (Centro Neural - Agent Activity)
      { source: "/api/activity", destination: `${palomaOsUrl}/api/activity` },
      { source: "/api/activity/:path*", destination: `${palomaOsUrl}/api/activity/:path*` },
      // Scheduler Status API
      { source: "/api/scheduler/:path*", destination: `${palomaOsUrl}/api/scheduler/:path*` },
      // Social Media API
      { source: "/api/social/:path*", destination: `${palomaOsUrl}/api/social/:path*` },
      // Intelligence API (SOV, Emotions, Narratives, Manipulation, Influence)
      { source: "/api/intelligence/:path*", destination: `${palomaOsUrl}/api/intelligence/:path*` },
      // Prediction API (Electoral Nowcasting)
      { source: "/api/prediction/:path*", destination: `${palomaOsUrl}/api/prediction/:path*` },
      // Fiscal Control API (SECOP II)
      { source: "/api/fiscal/:path*", destination: `${palomaOsUrl}/api/fiscal/:path*` },
      // Legal / Juridico API
      { source: "/api/legal/:path*", destination: `${palomaOsUrl}/api/legal/:path*` },
      // MCP Tools API
      { source: "/api/mcp/:path*", destination: `${palomaOsUrl}/api/mcp/:path*` },
      // Content API
      { source: "/api/content/:path*", destination: `${palomaOsUrl}/api/content/:path*` },
      // Video Strategy API
      { source: "/api/video/:path*", destination: `${palomaOsUrl}/api/video/:path*` },
      // Platform Accounts API
      { source: "/api/accounts", destination: `${palomaOsUrl}/api/accounts` },
      { source: "/api/accounts/:path*", destination: `${palomaOsUrl}/api/accounts/:path*` },
      // Support Tickets API
      { source: "/api/tickets", destination: `${palomaOsUrl}/api/tickets` },
      { source: "/api/tickets/:path*", destination: `${palomaOsUrl}/api/tickets/:path*` },
      // Salud 360 API
      { source: "/api/salud/:path*", destination: `${palomaOsUrl}/api/salud/:path*` },
      // Financiero API
      { source: "/api/financiero/:path*", destination: `${palomaOsUrl}/api/financiero/:path*` },
      // Health check
      { source: "/health", destination: `${palomaOsUrl}/health` },
    ];
  },
};

export default nextConfig;
