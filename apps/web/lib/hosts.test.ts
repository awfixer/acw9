import { describe, expect, test } from "vitest"

import {
  accountsHref,
  authRedirectTarget,
  dashHref,
  isLocalHostname,
  loginHref,
  safeRedirectTarget,
  signupHref,
  siteHref,
  surfaceForHost,
} from "./hosts"

describe("host routing", () => {
  test("identifies local hosts and surfaces", () => {
    expect(isLocalHostname("localhost")).toBe(true)
    expect(isLocalHostname("app.localhost")).toBe(true)
    expect(isLocalHostname("acw.rest")).toBe(false)
    expect(surfaceForHost("dash.acw.rest")).toBe("dash")
    expect(surfaceForHost("accounts.acw.rest")).toBe("accounts")
    expect(surfaceForHost("verify.acw.rest")).toBe("verify")
    expect(surfaceForHost("www.acw.rest")).toBe("site")
  })

  test("keeps same-origin paths local and names public origins in production", () => {
    expect(siteHref("/who", "localhost")).toBe("/who")
    expect(siteHref("/who", "acw.rest")).toBe("/who")
    expect(siteHref("/who", "dash.acw.rest")).toBe("https://acw.rest/who")
    expect(dashHref("/", "localhost")).toBe("/dash")
    expect(dashHref("/shop", "localhost")).toBe("/dash/shop")
    expect(dashHref("/", "acw.rest")).toBe("https://dash.acw.rest/")
    expect(dashHref("/shop", "dash.acw.rest")).toBe("/shop")
    expect(accountsHref("/login", "localhost")).toBe("/login")
    expect(accountsHref("/login", "acw.rest")).toBe(
      "https://accounts.acw.rest/login",
    )
  })

  test("builds auth links with a validated redirect target", () => {
    expect(loginHref(undefined, "localhost")).toBe("/login")
    expect(signupHref(undefined, "localhost")).toBe("/signup")
    expect(loginHref("https://acw.rest/places", "acw.rest")).toBe(
      "https://accounts.acw.rest/login?redirect=https%3A%2F%2Facw.rest%2Fplaces",
    )
    expect(signupHref("/noise", "acw.rest")).toBe(
      "https://accounts.acw.rest/signup?redirect=https%3A%2F%2Facw.rest%2Fnoise",
    )
    expect(loginHref("https://evil.example/x", "acw.rest")).toBe(
      "https://accounts.acw.rest/login",
    )
  })

  test("rejects untrusted redirect targets", () => {
    expect(safeRedirectTarget("/places")).toBe("/places")
    expect(safeRedirectTarget("//evil.example")).toBeUndefined()
    expect(safeRedirectTarget("javascript:alert(1)")).toBeUndefined()
    expect(safeRedirectTarget("https://acw.rest/places")).toBe(
      "https://acw.rest/places",
    )
    expect(safeRedirectTarget("http://acw.rest/places")).toBeUndefined()
    expect(safeRedirectTarget("https://evil.example")).toBeUndefined()
    expect(authRedirectTarget("/places", "acw.rest")).toBe(
      "https://acw.rest/places",
    )
  })
})
