// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, test, vi } from "vitest"

vi.mock("./clerk-provider", () => ({
  AppClerkProvider: ({ children }: { children?: ReactNode }) => (
    <div data-clerk-provider>{children}</div>
  ),
}))

afterEach(() => {
  cleanup()
})

describe("ClerkPage", () => {
  test("wraps Clerk content in the provider and suspense boundary", async () => {
    const { ClerkPage } = await import("./clerk-page")

    const { container } = render(
      <ClerkPage>
        <span>clerk content</span>
      </ClerkPage>,
    )

    expect(container.querySelector("[data-clerk-provider]")).not.toBeNull()
    expect(container.textContent).toBe("clerk content")
  })
})
