// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, test, vi } from "vitest"

type ProviderProps = {
  appearance?: unknown
  afterSignOutUrl?: string
  signInUrl?: string
  signUpUrl?: string
  taskUrls?: Record<string, string>
  children?: ReactNode
}

const mocks = vi.hoisted<{ props: ProviderProps[] }>(() => ({
  props: [],
}))

vi.mock("@clerk/nextjs", () => ({
  ClerkProvider: (props: ProviderProps) => {
    mocks.props.push(props)
    return <div data-clerk-provider>{props.children}</div>
  },
}))

vi.mock("@clerk/ui/themes", () => ({
  shadcn: { name: "shadcn-theme" },
}))

afterEach(() => {
  cleanup()
  mocks.props.length = 0
})

describe("AppClerkProvider", () => {
  test("applies the shadcn theme and app Clerk routes", async () => {
    const { AppClerkProvider } = await import("./clerk-provider")

    const { container } = render(
      <AppClerkProvider>
        <main>auth content</main>
      </AppClerkProvider>,
    )

    expect(mocks.props).toHaveLength(1)
    expect(mocks.props[0]).toMatchObject({
      appearance: { theme: { name: "shadcn-theme" } },
      afterSignOutUrl: "/",
      signInUrl: "/sign-in",
      signUpUrl: "/sign-up",
      taskUrls: {
        "choose-organization": "/tasks/choose-organization",
        "reset-password": "/tasks/reset-password",
        "setup-mfa": "/tasks/setup-mfa",
      },
    })
    expect(mocks.props[0]?.children).toBeDefined()
    expect(container.querySelector("[data-clerk-provider]")).not.toBeNull()
    expect(container.textContent).toBe("auth content")
  })
})
