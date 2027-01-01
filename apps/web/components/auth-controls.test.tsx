// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, describe, expect, test, vi } from "vitest"

import { expectNoAxeViolations } from "../test/a11y"
import { AuthControls } from "./auth-controls"

type AuthState = {
  isLoaded: boolean
  isSignedIn?: boolean
}

const mocks = vi.hoisted<{
  auth: AuthState
  userButtonProps: Array<{
    userProfileMode?: string
    userProfileUrl?: string
  }>
}>(() => ({
  auth: { isLoaded: true, isSignedIn: false },
  userButtonProps: [],
}))

const noop = vi.fn<() => void>()

vi.mock("@clerk/nextjs", () => ({
  useAuth: () => mocks.auth,
  SignInButton: ({ children }: { children?: ReactNode }) => children,
  SignUpButton: ({ children }: { children?: ReactNode }) => children,
  UserButton: (props: {
    userProfileMode?: string
    userProfileUrl?: string
  }) => {
    mocks.userButtonProps.push(props)
    return (
      <button type="button" data-user-button>
        Profile
      </button>
    )
  },
}))

vi.mock("./clerk-provider", () => ({
  AppClerkProvider: ({ children }: { children?: ReactNode }) => children,
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  mocks.auth = { isLoaded: true, isSignedIn: false }
  mocks.userButtonProps.length = 0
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

  test("renders the account link and user button when signed in", async () => {
    mocks.auth = { isLoaded: true, isSignedIn: true }
    const onNavigate = vi.fn<() => void>()
    render(
      <AuthControls
        isDash={false}
        hostname="acw.rest"
        onNavigate={onNavigate}
      />,
    )

    expect(
      screen.getByRole("link", { name: "Dashboard" }).getAttribute("href"),
    ).toBe("/account")
    expect(mocks.userButtonProps).toEqual([
      {
        userProfileMode: "navigation",
        userProfileUrl: "/account",
      },
    ])
    fireEvent.click(screen.getByRole("button", { name: "Profile" }))
    await waitFor(() => {
      expect(onNavigate).toHaveBeenCalledOnce()
    })
  })

  test("hides the dashboard link on the dashboard and while loading", () => {
    mocks.auth = { isLoaded: true, isSignedIn: true }
    const { container, rerender } = render(
      <AuthControls isDash hostname="localhost" onNavigate={noop} />,
    )

    expect(
      screen.queryAllByRole("link").map((link) => link.textContent),
    ).toEqual([])
    expect(
      screen.getAllByRole("button").map((button) => button.textContent),
    ).toContain("Profile")

    mocks.auth = { isLoaded: false }
    rerender(<AuthControls isDash hostname="localhost" onNavigate={noop} />)
    expect(container.innerHTML).toBe("")
  })
})
