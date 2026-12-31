// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted<{ appearance: unknown }>(() => ({
  appearance: undefined,
}))

vi.mock("@clerk/nextjs", () => ({
  ClerkProvider: ({
    appearance,
    children,
  }: {
    appearance?: unknown
    children?: ReactNode
  }) => {
    mocks.appearance = appearance
    return <div data-clerk-provider>{children}</div>
  },
}))

vi.mock("@clerk/ui/themes", () => ({
  shadcn: { name: "shadcn-theme" },
}))

afterEach(() => {
  cleanup()
  mocks.appearance = undefined
})

describe("AppClerkProvider", () => {
  test("applies the shadcn Clerk theme", async () => {
    const { AppClerkProvider } = await import("./clerk-provider")

    const { container } = render(
      <AppClerkProvider>
        <main>auth content</main>
      </AppClerkProvider>,
    )

    expect(mocks.appearance).toEqual({ theme: { name: "shadcn-theme" } })
    expect(container.querySelector("[data-clerk-provider]")).not.toBeNull()
    expect(container.textContent).toBe("auth content")
  })
})
