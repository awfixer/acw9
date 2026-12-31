import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, test, vi } from "vitest"

vi.mock("@clerk/nextjs", () => ({
  SignIn: () => <div data-clerk-sign-in />,
  SignUp: () => <div data-clerk-sign-up />,
}))

vi.mock("@/components/clerk-provider", () => ({
  AppClerkProvider: ({ children }: { children?: React.ReactNode }) => (
    <div data-clerk-provider>{children}</div>
  ),
}))

describe("Clerk auth pages", () => {
  test("renders Clerk sign-in inside Suspense", async () => {
    const { default: SignInPage } =
      await import("./sign-in/[[...sign-in]]/page")

    const html = renderToStaticMarkup(<SignInPage />)
    expect(html).toContain("data-clerk-provider")
    expect(html).toContain("data-clerk-sign-in")
  })

  test("renders Clerk sign-up inside Suspense", async () => {
    const { default: SignUpPage } =
      await import("./sign-up/[[...sign-up]]/page")

    const html = renderToStaticMarkup(<SignUpPage />)
    expect(html).toContain("data-clerk-provider")
    expect(html).toContain("data-clerk-sign-up")
  })
})
