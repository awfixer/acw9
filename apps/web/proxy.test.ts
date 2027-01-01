import { describe, expect, test } from "vitest"

import { config } from "./proxy"

describe("Clerk proxy", () => {
  test("runs on app routes, API routes, and Clerk frontend routes", () => {
    expect(config.matcher).toContain("/__clerk/(.*)")
    expect(config.matcher).toContain("/(api|trpc)(.*)")
  })
})
