import { describe, expect, test } from "vitest"

import nextConfig from "./next.config"

async function loadHeaders() {
  if (typeof nextConfig.headers !== "function") {
    throw new TypeError("next.config is missing headers()")
  }
  const groups = await nextConfig.headers()
  const headers = groups[0]?.headers
  if (headers === undefined) {
    throw new Error("next.config headers() returned no header group")
  }
  return headers
}

async function loadCsp() {
  const headers = await loadHeaders()
  const csp = headers.find(
    (header) => header.key === "Content-Security-Policy",
  )?.value
  if (csp === undefined) {
    throw new Error("Content-Security-Policy header is missing")
  }
  return csp
}

function parseDirectives(csp: string) {
  return new Map(
    csp.split("; ").map((directive) => {
      const [name, ...sources] = directive.split(" ")
      return [name, sources]
    }),
  )
}

describe("next.config security headers", () => {
  test("keeps the proxy URL unnormalized for Clerk middleware", () => {
    expect(nextConfig.skipProxyUrlNormalize).toBe(true)
  })

  test("allows the Fingerprint custom subdomain and worker", async () => {
    const directives = parseDirectives(await loadCsp())

    expect(directives.get("default-src")).toEqual(["'self'"])
    expect(directives.get("script-src")).toContain("https://9.acw.rest")
    expect(directives.get("connect-src")).toContain("https://9.acw.rest")
    expect(directives.get("worker-src")).toEqual(["'self'", "blob:"])
  })

  test("allows Clerk's development, production, and protection hosts", async () => {
    const directives = parseDirectives(await loadCsp())

    expect(directives.get("script-src")).toEqual(
      expect.arrayContaining([
        "https://*.clerk.accounts.dev",
        "https://clerk.acw.rest",
        "https://challenges.cloudflare.com",
        "https://*.protect.clerk.com",
      ]),
    )
    expect(directives.get("connect-src")).toEqual(
      expect.arrayContaining([
        "https://*.clerk.accounts.dev",
        "https://clerk.acw.rest",
        "https://clerk-telemetry.com",
        "https://*.clerk-telemetry.com",
        "https://*.protect.clerk.com:*",
      ]),
    )
    expect(directives.get("img-src")).toEqual(
      expect.arrayContaining([
        "https://img.clerk.com",
        "https://clerk.acw.rest",
        "https:",
      ]),
    )
    expect(directives.get("frame-src")).toEqual(
      expect.arrayContaining([
        "https://clerk.acw.rest",
        "https://*.clerk.accounts.dev",
        "https://challenges.cloudflare.com",
        "https://*.protect.clerk.com",
      ]),
    )
    expect(directives.get("form-action")).toEqual(
      expect.arrayContaining([
        "'self'",
        "https://clerk.acw.rest",
        "https://*.clerk.accounts.dev",
      ]),
    )
  })

  test("allows loopback OAuth redirects after the consent form submission", async () => {
    const directives = parseDirectives(await loadCsp())

    expect(directives.get("form-action")).toEqual(
      expect.arrayContaining(["http://127.0.0.1:*", "http://localhost:*"]),
    )
  })

  test("does not keep unused Fingerprint default origins in CSP", async () => {
    const directives = parseDirectives(await loadCsp())

    expect(directives.get("script-src")).not.toContain("https://fpnpmcdn.net")
    expect(directives.get("connect-src")).not.toContain("https://api.fpjs.io")
  })
})
