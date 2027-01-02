// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, test } from "vitest"

import { expectNoAxeViolations } from "@/test/a11y"

import UmcpPage, { metadata } from "./page"

afterEach(() => {
  cleanup()
})

describe("UmcpPage", () => {
  test("lists both MCP servers with their URLs and not-live status", async () => {
    const { container } = render(<UmcpPage />)

    expect(
      screen.getByRole("heading", { level: 1, name: /MCP servers we host/iu }),
    ).toBeTruthy()
    expect(screen.getByText("Neither server is live yet.").textContent).toBe(
      "Neither server is live yet.",
    )

    for (const [name, description, url] of [
      ["ex", "MCP server for hex.pm and hexdocs.pm.", "ex.umcp.app/mcp"],
      ["rs", "MCP server for crates.io and docs.rs.", "rs.umcp.app/mcp"],
    ] as const) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeTruthy()
      expect(screen.getByText(description)).toBeTruthy()
      expect(screen.getByText(url).tagName).toBe("CODE")
    }

    expect(screen.getAllByText("Not live yet")).toHaveLength(2)
    expect(metadata.title).toBe("UMCP — acw")
    expect(metadata.description).toMatch(/MCP servers/iu)
    await expectNoAxeViolations(container)
  })
})
