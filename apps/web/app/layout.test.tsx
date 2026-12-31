import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, test, vi } from "vitest"

vi.mock("@workspace/ui/globals.css", () => ({}))

vi.mock("./theme-transition.css", () => ({}))

vi.mock("next/font/google", () => ({
  Geist: () => ({ variable: "--font-sans" }),
  Geist_Mono: () => ({ variable: "--font-mono" }),
}))

vi.mock("@vercel/analytics/next", () => ({
  Analytics: () => null,
}))

vi.mock("@vercel/speed-insights/next", () => ({
  SpeedInsights: () => null,
}))

vi.mock("@/components/nav", () => ({
  default: () => <nav>nav</nav>,
}))

vi.mock("@/components/providers", () => ({
  Providers: ({ children }: { children?: React.ReactNode }) => (
    <section data-providers>{children}</section>
  ),
}))

describe("RootLayout", () => {
  test("wraps the app in the shared providers", async () => {
    const { default: RootLayout } = await import("./layout")

    const html = renderToStaticMarkup(
      <RootLayout>
        <p>page content</p>
      </RootLayout>,
    )

    expect(html).toContain('data-providers="true"')
    expect(html).toContain("page content")
    expect(html.indexOf("data-providers")).toBeLessThan(
      html.indexOf("page content"),
    )
  })
})
