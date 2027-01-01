// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, test, vi } from "vitest"

vi.mock("./theme-provider", () => ({
  ThemeProvider: ({ children }: { children?: ReactNode }) => (
    <div data-theme-provider>{children}</div>
  ),
}))

afterEach(() => {
  cleanup()
})

describe("Providers", () => {
  test("wraps the app in the theme provider", async () => {
    const { Providers } = await import("./providers")

    const { container } = render(
      <Providers>
        <main>app content</main>
      </Providers>,
    )

    expect(container.querySelector("[data-theme-provider]")).not.toBeNull()
    expect(container.textContent).toBe("app content")
  })
})
