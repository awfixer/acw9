import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  protect: vi.fn<() => Promise<void>>(),
}))

vi.mock("@clerk/nextjs", () => ({
  TaskChooseOrganization: ({
    redirectUrlComplete,
  }: {
    redirectUrlComplete: string
  }) => <div data-clerk-task-choose-organization={redirectUrlComplete} />,
  TaskResetPassword: ({
    redirectUrlComplete,
  }: {
    redirectUrlComplete: string
  }) => <div data-clerk-task-reset-password={redirectUrlComplete} />,
  TaskSetupMFA: ({ redirectUrlComplete }: { redirectUrlComplete: string }) => (
    <div data-clerk-task-setup-mfa={redirectUrlComplete} />
  ),
}))

vi.mock("./(oauth)/oauth-clerk", () => ({
  OAuthConsentGate: () => <div data-clerk-oauth-consent />,
  OAuthDeviceVerificationGate: () => <div data-clerk-oauth-device />,
  OAuthSSOCallback: () => <div data-clerk-sso-callback />,
}))

vi.mock("@clerk/nextjs/server", () => ({
  auth: { protect: mocks.protect },
}))

vi.mock("@/components/clerk-page", () => ({
  ClerkPage: ({ children }: { children?: React.ReactNode }) => (
    <div data-clerk-page>{children}</div>
  ),
}))

vi.mock("@/components/clerk-provider", () => ({
  AppClerkProvider: ({ children }: { children?: React.ReactNode }) => (
    <div data-clerk-provider>{children}</div>
  ),
}))

beforeEach(() => {
  mocks.protect.mockReset()
  mocks.protect.mockResolvedValue()
})

describe("Clerk OAuth and task pages", () => {
  test("renders the reset password task page", async () => {
    const { default: Page } = await import("./(app)/tasks/reset-password/page")
    const html = renderToStaticMarkup(<Page />)
    expect(html).toContain('data-clerk-task-reset-password="/account"')
  })

  test("renders the setup MFA task page", async () => {
    const { default: Page } = await import("./(app)/tasks/setup-mfa/page")
    const html = renderToStaticMarkup(<Page />)
    expect(html).toContain('data-clerk-task-setup-mfa="/account"')
  })

  test("renders the choose organization task page", async () => {
    const { default: Page } =
      await import("./(app)/tasks/choose-organization/page")
    const html = renderToStaticMarkup(<Page />)
    expect(html).toContain('data-clerk-task-choose-organization="/account"')
  })

  test("renders the OAuth consent page with the required referrer policy", async () => {
    const consentPage = await import("./(oauth)/oauth/consent/page")
    const html = renderToStaticMarkup(<consentPage.default />)
    expect(html).toContain("data-clerk-oauth-consent")
    expect(consentPage.metadata.referrer).toBe(
      "strict-origin-when-cross-origin",
    )
  })

  test("protects and renders the OAuth device page", async () => {
    const devicePage = await import("./(oauth)/oauth/device/page")
    const html = renderToStaticMarkup(await devicePage.default())
    expect(mocks.protect).toHaveBeenCalledOnce()
    expect(html).toContain("data-clerk-oauth-device")
    expect(devicePage.metadata.referrer).toBe("strict-origin-when-cross-origin")
  })

  test("renders the SSO callback page", async () => {
    const { default: Page } = await import("./(oauth)/sso-callback/page")
    const html = renderToStaticMarkup(<Page />)
    expect(html).toContain("data-clerk-sso-callback")
  })
})
