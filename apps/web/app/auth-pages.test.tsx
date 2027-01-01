import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, test, vi } from "vitest"

vi.mock("@clerk/nextjs", () => ({
  SignIn: () => <div data-clerk-sign-in />,
  SignUp: () => <div data-clerk-sign-up />,
}))

vi.mock("@/components/clerk-page", () => ({
  ClerkPage: ({ children }: { children?: React.ReactNode }) => (
    <div data-clerk-page>{children}</div>
  ),
}))

describe("Clerk auth pages", () => {
  test("renders Clerk sign-in inside the Clerk page shell", async () => {
    const { default: SignInPage } =
      await import("./(app)/sign-in/[[...sign-in]]/page")

    const html = renderToStaticMarkup(<SignInPage />)
    expect(html).toContain("data-clerk-page")
    expect(html).toContain("data-clerk-sign-in")
  })

  test("renders Clerk sign-up inside the Clerk page shell", async () => {
    const { default: SignUpPage } =
      await import("./(app)/sign-up/[[...sign-up]]/page")

    const html = renderToStaticMarkup(<SignUpPage />)
    expect(html).toContain("data-clerk-page")
    expect(html).toContain("data-clerk-sign-up")
  })
})
