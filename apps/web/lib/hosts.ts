// Host and cross-surface link rules shared by the nav. Pure functions only
// (no framework imports) so they work on both the server and the client.
//
// Production serves the same app on:
//   acw.rest / www.acw.rest  — the public site
//   accounts.acw.rest        — auth only (login, signup, MFA, device, OTT)
//   dash.acw.rest            — the account + bot dashboard
//   verify.acw.rest          — public Discord Linked Roles verification flow
//
// Local development runs everything on localhost:3000: auth pages stay at
// /login etc. and the dashboard lives at /dash/* (no subdomain required).

export const ACW_DOMAIN = "acw.rest"

export type Surface = "site" | "accounts" | "dash" | "verify"
export type AcwSubdomain =
  "www" | "accounts" | "dash" | "verify" | "discordbot" | null

export function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase()
  return (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "[::1]" ||
    host.endsWith(".localhost")
  )
}

export function surfaceForHost(hostname: string): Surface {
  const host = hostname.toLowerCase()
  if (host.startsWith("accounts.")) return "accounts"
  if (host.startsWith("dash.")) return "dash"
  if (host.startsWith("verify.")) return "verify"
  return "site"
}

/**
 * Public origin for an acw host derived from the current hostname, so the
 * client bundle never embeds a full production URL literal.
 */
export function acwOrigin(subdomain: AcwSubdomain, _hostname: string): string {
  return `https://${subdomain ? `${subdomain}.${ACW_DOMAIN}` : ACW_DOMAIN}`
}

export function accountsHref(path: string, hostname: string): string {
  if (surfaceForHost(hostname) === "accounts" || isLocalHostname(hostname)) {
    return path
  }
  return `${acwOrigin("accounts", hostname)}${path}`
}

export function dashHref(path: string, hostname: string): string {
  if (surfaceForHost(hostname) === "dash") return path
  if (isLocalHostname(hostname)) return path === "/" ? "/dash" : `/dash${path}`
  return `${acwOrigin("dash", hostname)}${path}`
}

export function siteHref(path: string, hostname: string): string {
  if (isLocalHostname(hostname) || surfaceForHost(hostname) === "site") {
    return path
  }
  return `${acwOrigin(null, hostname)}${path}`
}

/**
 * Absolute URLs for `?redirect=` / OAuth callbackURL values: local
 * development stays same-origin relative, production always names the public
 * origin so cross-subdomain redirects land on the right host.
 */
export function siteRedirectUrl(path: string, hostname: string): string {
  return isLocalHostname(hostname)
    ? path
    : `${acwOrigin(null, hostname)}${path}`
}

export function authRedirectTarget(
  value: unknown,
  hostname: string,
): string | undefined {
  const safe = safeRedirectTarget(value)
  if (safe === undefined) return undefined
  if (safe.startsWith("/")) return siteRedirectUrl(safe, hostname)
  return safe
}

export function loginHref(
  redirect: string | undefined,
  hostname: string,
): string {
  const target =
    redirect !== undefined && redirect !== ""
      ? authRedirectTarget(redirect, hostname)
      : undefined
  const path =
    target === undefined
      ? "/login"
      : `/login?redirect=${encodeURIComponent(target)}`
  return accountsHref(path, hostname)
}

export function signupHref(
  redirect: string | undefined,
  hostname: string,
): string {
  const target =
    redirect !== undefined && redirect !== ""
      ? authRedirectTarget(redirect, hostname)
      : undefined
  const path =
    target === undefined
      ? "/signup"
      : `/signup?redirect=${encodeURIComponent(target)}`
  return accountsHref(path, hostname)
}

const TRUSTED_REDIRECT_HOSTS = new Set([
  "acw.rest",
  "www.acw.rest",
  "accounts.acw.rest",
  "dash.acw.rest",
  "verify.acw.rest",
  "discordbot.acw.rest",
  "install.acw.rest",
])

/**
 * Post-auth redirects may be a single-slash local path or an absolute URL on
 * one of the acw hosts (or a local dev host). Anything else is rejected so
 * login links cannot be used as open redirects.
 */
export function isTrustedRedirectTarget(value: string): boolean {
  if (
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.startsWith("/\\")
  ) {
    return true
  }
  try {
    const url = new URL(value)
    const host = url.hostname.toLowerCase()
    if (TRUSTED_REDIRECT_HOSTS.has(host)) return url.protocol === "https:"
    if (isLocalHostname(host)) {
      return url.protocol === "http:" || url.protocol === "https:"
    }
    return false
  } catch {
    return false
  }
}

export function safeRedirectTarget(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length === 0) return undefined
  if (
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.startsWith("/\\")
  ) {
    return value
  }
  return isTrustedRedirectTarget(value) ? value : undefined
}
