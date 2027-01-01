// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import type { AnchorHTMLAttributes, ReactNode } from "react"
import { afterEach, describe, expect, test, vi } from "vitest"

import { expectNoAxeViolations } from "../../../test/a11y"
import BuildDocsPage from "./docs/page"
import BuildEnterprisePage from "./enterprise/page"
import BuildModelsPage from "./models/page"
import BuildPlansPage from "./plans/page"

vi.mock("next/link", () => ({
  default: function MockLink({
    href,
    children,
    prefetch,
    ...rest
  }: {
    href: string
    children?: ReactNode
    prefetch?: unknown
  } & AnchorHTMLAttributes<HTMLAnchorElement>) {
    return (
      <a
        href={href}
        data-prefetch={prefetch === true ? "true" : undefined}
        {...rest}
      >
        {children}
      </a>
    )
  },
}))

afterEach(() => {
  cleanup()
})

describe("Build subpages", () => {
  test("plans lists Base, Pro, Ultra, and Max at 25, 100, 250, and 500", async () => {
    const { container } = render(<BuildPlansPage />)
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Plans")
    for (const [name, price] of [
      ["Base", "$25"],
      ["Pro", "$100"],
      ["Ultra", "$250"],
      ["Max", "$500"],
    ] as const) {
      expect(screen.getByText(name).textContent).toBe(name)
      expect(screen.getByText(price).textContent).toBe(price)
    }
    await expectNoAxeViolations(container)
  })

  test("docs carries the compiled docs notice", async () => {
    const { container } = render(<BuildDocsPage />)
    expect(
      screen.getByText(
        "all build docs ship compiled into build, just ask build",
      ).textContent,
    ).toBe("all build docs ship compiled into build, just ask build")
    await expectNoAxeViolations(container)
  })

  test("models and enterprise render helpful next steps", async () => {
    const models = render(<BuildModelsPage />)
    expect(
      screen.getByRole("link", { name: "Read docs" }).getAttribute("href"),
    ).toBe("/build/docs")
    await expectNoAxeViolations(models.container)
    cleanup()

    const enterprise = render(<BuildEnterprisePage />)
    expect(
      screen.getByText(/interested in what you want us to support/u)
        .textContent,
    ).toBe(
      "Enterprise isn't offered yet, but we're interested in what you want us to support. Tell us what your team needs and we'll build toward it.",
    )
    expect(
      screen
        .getByRole("link", { name: "Tell us what you need" })
        .getAttribute("href"),
    ).toBe("/support")
    await expectNoAxeViolations(enterprise.container)
  })
})
