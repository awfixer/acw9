// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  redirectToSignIn: vi.fn<() => void>(),
  useAuth: vi.fn<() => { isLoaded: boolean; isSignedIn: boolean }>(),
}))

vi.mock("@clerk/nextjs", () => ({
  AuthenticateWithRedirectCallback: () => <div data-clerk-sso-callback />,
  OAuthConsent: () => <div data-clerk-oauth-consent />,
  OAuthDeviceVerification: () => <div data-clerk-oauth-device />,
  useAuth: mocks.useAuth,
}))

vi.mock("./oauth-redirect", () => ({
  redirectToSignIn: mocks.redirectToSignIn,
}))

beforeEach(() => {
  mocks.redirectToSignIn.mockReset()
  mocks.useAuth.mockReset()
})

afterEach(() => {
  cleanup()
})

describe("OAuth client components", () => {
  test("renders nothing while Clerk is loading", async () => {
    mocks.useAuth.mockReturnValue({ isLoaded: false, isSignedIn: false })
    const { OAuthConsentGate } = await import("./oauth-clerk")

    const { container } = render(<OAuthConsentGate />)

    expect(container.innerHTML).toBe("")
    expect(mocks.redirectToSignIn).not.toHaveBeenCalled()
  })

  test("redirects signed-out visitors to sign in", async () => {
    mocks.useAuth.mockReturnValue({ isLoaded: true, isSignedIn: false })
    const { OAuthConsentGate } = await import("./oauth-clerk")

    const { container } = render(<OAuthConsentGate />)

    expect(container.innerHTML).toBe("")
    await waitFor(() => {
      expect(mocks.redirectToSignIn).toHaveBeenCalledOnce()
    })
  })

  test("renders OAuthConsent for signed-in users", async () => {
    mocks.useAuth.mockReturnValue({ isLoaded: true, isSignedIn: true })
    const { OAuthConsentGate } = await import("./oauth-clerk")

    const { container } = render(<OAuthConsentGate />)

    expect(container.querySelector("[data-clerk-oauth-consent]")).not.toBeNull()
    expect(mocks.redirectToSignIn).not.toHaveBeenCalled()
  })

  test("renders the device verification and SSO callback components", async () => {
    const { OAuthDeviceVerificationGate, OAuthSSOCallback } =
      await import("./oauth-clerk")

    const { container } = render(
      <>
        <OAuthDeviceVerificationGate />
        <OAuthSSOCallback />
      </>,
    )

    expect(container.innerHTML).toContain("data-clerk-oauth-device")
    expect(container.innerHTML).toContain("data-clerk-sso-callback")
  })
})
