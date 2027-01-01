import type { NextConfig } from "next"

const isDev = process.env.NODE_ENV !== "production"

const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://va.vercel-scripts.com https://9.acw.rest https://clerk.acw.rest https://*.clerk.accounts.dev https://challenges.cloudflare.com https://*.protect.clerk.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://img.clerk.com https://clerk.acw.rest https://*.clerk.accounts.dev https:",
  "font-src 'self' data:",
  `connect-src 'self' https://vitals.vercel-insights.com https://va.vercel-scripts.com https://9.acw.rest https://clerk.acw.rest https://*.clerk.accounts.dev https://clerk-telemetry.com https://*.clerk-telemetry.com https://*.protect.clerk.com:*${isDev ? " ws: wss:" : ""}`,
  "worker-src 'self' blob:",
  "frame-src 'self' https://clerk.acw.rest https://*.clerk.accounts.dev https://challenges.cloudflare.com https://*.protect.clerk.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://clerk.acw.rest https://*.clerk.accounts.dev http://127.0.0.1:* http://localhost:*",
].join("; ")

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
]

const nextConfig: NextConfig = {
  agentRules: false,
  skipProxyUrlNormalize: true,
  experimental: {
    agentUpgrade: false,
  },
  transpilePackages: ["@workspace/ui"],
  headers() {
    return Promise.resolve([
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
    ])
  },
}

export default nextConfig
