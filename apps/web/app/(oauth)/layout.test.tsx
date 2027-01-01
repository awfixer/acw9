import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, test } from "vitest"

describe("OAuthLayout", () => {
  test("renders OAuth pages without shared navigation", async () => {
    const { default: OAuthLayout } = await import("./layout")

    const html = renderToStaticMarkup(
      <OAuthLayout>
        <p>consent content</p>
      </OAuthLayout>,
    )

    expect(html).toContain("<main")
    expect(html).toContain("consent content")
    expect(html).not.toContain("<nav")
  })
})
