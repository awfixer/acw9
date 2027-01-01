import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  protect: vi.fn<() => Promise<void>>(),
}))

vi.mock("@clerk/nextjs", () => ({
  APIKeys: () => <div data-clerk-api-keys />,
  CreateOrganization: () => <div data-clerk-create-organization />,
  OrganizationList: () => <div data-clerk-organization-list />,
  OrganizationProfile: () => <div data-clerk-organization-profile />,
  UserProfile: () => <div data-clerk-user-profile />,
  Waitlist: () => <div data-clerk-waitlist />,
}))

vi.mock("@clerk/nextjs/server", () => ({
  auth: { protect: mocks.protect },
}))

vi.mock("@/components/clerk-page", () => ({
  ClerkPage: ({ children }: { children?: React.ReactNode }) => (
    <div data-clerk-page>{children}</div>
  ),
}))

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
  }: {
    href: string
    children?: React.ReactNode
  }) => <a href={href}>{children}</a>,
}))

beforeEach(() => {
  mocks.protect.mockReset()
  mocks.protect.mockResolvedValue()
})

describe("Clerk pages", () => {
  test("protects and renders the account profile page", async () => {
    const { default: Page } =
      await import("./(app)/account/[[...account]]/page")
    const html = renderToStaticMarkup(await Page())
    expect(mocks.protect).toHaveBeenCalledOnce()
    expect(html).toContain("data-clerk-user-profile")
  })

  test("protects and renders the organization profile page", async () => {
    const { default: Page } =
      await import("./(app)/organization/[[...organization]]/page")
    const html = renderToStaticMarkup(await Page())
    expect(mocks.protect).toHaveBeenCalledOnce()
    expect(html).toContain("data-clerk-organization-profile")
  })

  test("protects and renders the create organization page", async () => {
    const { default: Page } =
      await import("./(app)/create-organization/[[...create-organization]]/page")
    const html = renderToStaticMarkup(await Page())
    expect(mocks.protect).toHaveBeenCalledOnce()
    expect(html).toContain("data-clerk-create-organization")
  })

  test("protects and renders the organization list page", async () => {
    const { default: Page } =
      await import("./(app)/organizations/[[...organizations]]/page")
    const html = renderToStaticMarkup(await Page())
    expect(mocks.protect).toHaveBeenCalledOnce()
    expect(html).toContain("data-clerk-organization-list")
  })

  test("protects and renders the API keys page", async () => {
    const { default: Page } = await import("./(app)/api-keys/page")
    const html = renderToStaticMarkup(await Page())
    expect(mocks.protect).toHaveBeenCalledOnce()
    expect(html).toContain("data-clerk-api-keys")
  })

  test("renders the waitlist page", async () => {
    const { default: Page } =
      await import("./(app)/waitlist/[[...waitlist]]/page")
    const html = renderToStaticMarkup(<Page />)
    expect(html).toContain("data-clerk-waitlist")
  })

  test("renders the unauthorized sign-in confirmation page", async () => {
    const { default: Page } = await import("./(app)/unauthorized-sign-in/page")
    const html = renderToStaticMarkup(<Page />)
    expect(html).toContain("Session revoked")
    expect(html).toContain('href="/sign-in"')
  })
})
