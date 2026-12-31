// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, test, vi } from "vitest"

import { expectNoAxeViolations } from "../test/a11y"
import { AuthControls } from "./auth-controls"

type AuthState = {
  isLoaded: boolean
  isSignedIn?: boolean
}

const mocks = vi.hoisted<{ auth: AuthState }>(() => ({
  auth: { isLoaded: true, isSignedIn: false },
}))

const noop = vi.fn<() => void>()

vi.mock("@clerk/nextjs", () => ({
  useAuth: () => mocks.auth,
  SignInButton: ({ children }: { children?: ReactNode }) => children,
  SignUpButton: ({ children }: { children?: ReactNode }) => children,
  UserButton: () => <span data-user-button />,
}))

vi.mock("./clerk-provider", () => ({
  AppClerkProvider: ({ children }: { children?: ReactNode }) => children,
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  mocks.auth = { isLoaded: true, isSignedIn: false }
})

describe("AuthControls", () => {
  test("renders sign-in and sign-up controls when signed out", async () => {
    const onNavigate = vi.fn<() => void>()
    const { container } = render(
      <AuthControls
        isDash={false}
        hostname="localhost"
        onNavigate={onNavigate}
      />,
    )

    fireEvent.click(screen.getByRole("button", { name: "Sign in" }))
    fireEvent.click(screen.getByRole("button", { name: "Sign up" }))
    expect(onNavigate).toHaveBeenCalledTimes(2)
    await expectNoAxeViolations(container)
  })

  test("renders the dashboard link and user button when signed in", () => {
    mocks.auth = { isLoaded: true, isSignedIn: true }
    render(
      <AuthControls isDash={false} hostname="acw.rest" onNavigate={noop} />,
    )

    expect(
      screen.getByRole("link", { name: "Dashboard" }).getAttribute("href"),
    ).toBe("https://dash.acw.rest/")
    expect(document.querySelector("[data-user-button]")).not.toBeNull()
  })

  test("hides the dashboard link on the dashboard and while loading", () => {
    mocks.auth = { isLoaded: true, isSignedIn: true }
    const { container, rerender } = render(
      <AuthControls isDash hostname="localhost" onNavigate={noop} />,
    )

    expect(
      screen.queryAllByRole("link").map((link) => link.textContent),
    ).toEqual([])
    expect(container.querySelector("[data-user-button]")).not.toBeNull()

    mocks.auth = { isLoaded: false }
    rerender(<AuthControls isDash hostname="localhost" onNavigate={noop} />)
    expect(container.innerHTML).toBe("")
  })
})
