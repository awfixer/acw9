import { describe, expect, test } from "vitest"

import { createRateLimiter } from "./rate-limit"

describe("createRateLimiter", () => {
  test("allows requests up to the limit and denies the next one", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000 })
    const now = 10_000

    expect(limiter.check("ip", now).allowed).toBe(true)
    expect(limiter.check("ip", now).allowed).toBe(true)
    const limited = limiter.check("ip", now + 250)
    expect(limited.allowed).toBe(false)
    expect(limited).toHaveProperty("retryAfterSeconds", 1)
  })

  test("tracks keys independently", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000 })
    const now = 10_000

    expect(limiter.check("one", now).allowed).toBe(true)
    expect(limiter.check("two", now).allowed).toBe(true)
    const limited = limiter.check("one", now)
    expect(limited.allowed).toBe(false)
    expect(limited).toHaveProperty("retryAfterSeconds", 1)
  })

  test("starts a fresh window after expiry", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000 })

    expect(limiter.check("ip", 10_000).allowed).toBe(true)
    const limited = limiter.check("ip", 10_999)
    expect(limited.allowed).toBe(false)
    expect(limited).toHaveProperty("retryAfterSeconds", 1)
    expect(limiter.check("ip", 11_000).allowed).toBe(true)
  })

  test("reports the remaining wait in seconds", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 60_000 })

    expect(limiter.check("ip", 10_000).allowed).toBe(true)
    const limited = limiter.check("ip", 25_000)
    expect(limited.allowed).toBe(false)
    expect(limited).toHaveProperty("retryAfterSeconds", 45)
  })
})
