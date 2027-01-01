import { renderToStaticMarkup } from "react-dom/server"
import { afterEach, describe, expect, test, vi } from "vitest"

vi.mock("@/components/fingerprint-provider", () => ({
  FingerprintClientProvider: ({ children }: { children?: React.ReactNode }) => (
    <section data-fingerprint-provider>{children}</section>
  ),
}))

vi.mock("@/components/nav", () => ({
  default: () => <nav>nav</nav>,
}))

vi.mock("@vercel/analytics/next", () => ({
  Analytics: () => <div data-analytics />,
}))

vi.mock("@vercel/speed-insights/next", () => ({
  SpeedInsights: () => <div data-speed-insights />,
}))

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe("AppLayout", () => {
  test("renders the nav and main content inside the fingerprint provider", async () => {
    vi.stubEnv("VERCEL", "")
    const { default: AppLayout } = await import("./layout")

    const html = renderToStaticMarkup(
      <AppLayout>
        <p>page content</p>
      </AppLayout>,
    )

    expect(html).toContain('data-fingerprint-provider="true"')
    expect(html).toContain("<nav>nav</nav>")
    expect(html).toContain("<main><p>page content</p></main>")
    expect(html).not.toContain("data-analytics")
    expect(html).not.toContain("data-speed-insights")
  })

  test("loads Vercel analytics on Vercel deployments", async () => {
    vi.stubEnv("VERCEL", "1")
    const { default: AppLayout } = await import("./layout")

    const html = renderToStaticMarkup(
      <AppLayout>
        <p>page content</p>
      </AppLayout>,
    )

    expect(html).toContain("data-analytics")
    expect(html).toContain("data-speed-insights")
  })
})
