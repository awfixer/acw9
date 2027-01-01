// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react"
import type { AnchorHTMLAttributes, ReactNode } from "react"
import { afterEach, describe, expect, test, vi } from "vitest"

import { expectNoAxeViolations } from "../../../../test/a11y"
import { BuildNav } from "./build-nav"

const mocks = vi.hoisted(() => ({ pathname: "/build" }))

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
}))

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
  document.body.style.overflow = ""
  mocks.pathname = "/build"
})

describe("<BuildNav />", () => {
  test("renders the numbered Build links without axe violations", async () => {
    const { container } = render(<BuildNav />)
    expect(
      screen.getByRole("link", { name: "Docs" }).getAttribute("href"),
    ).toBe("/build/docs")
    expect(
      screen.getByRole("link", { name: "Models" }).getAttribute("href"),
    ).toBe("/build/models")
    expect(
      screen.getByRole("link", { name: "Subscriptions" }).getAttribute("href"),
    ).toBe("/build/plans")
    expect(
      screen.getByRole("link", { name: "Enterprise" }).getAttribute("href"),
    ).toBe("/build/enterprise")
    await expectNoAxeViolations(container)
  })

  test("opens the mobile menu, locks scroll, and closes on Escape", () => {
    render(<BuildNav />)
    const toggle = screen.getByRole("button", { name: "Open menu" })
    const sheet = document.querySelector("#build-site-menu")
    expect(sheet?.hasAttribute("hidden")).toBe(true)

    fireEvent.click(toggle)
    expect(
      screen
        .getByRole("button", { name: "Close menu" })
        .getAttribute("aria-expanded"),
    ).toBe("true")
    expect(sheet?.hasAttribute("hidden")).toBe(false)
    expect(document.body.style.overflow).toBe("hidden")

    fireEvent.keyDown(window, { key: "Escape" })
    expect(sheet?.hasAttribute("hidden")).toBe(true)
    expect(document.body.style.overflow).toBe("")
  })

  test("marks only the active section and its nested routes", () => {
    mocks.pathname = "/build/plans"
    render(<BuildNav />)
    const sidebar = screen.getByRole("navigation", { name: "Build" })
    expect(
      within(sidebar)
        .getByRole("link", { name: "Subscriptions" })
        .getAttribute("aria-current"),
    ).toBe("page")
    expect(
      within(sidebar)
        .getByRole("link", { name: "Models" })
        .getAttribute("aria-current"),
    ).toBeNull()
    expect(
      within(sidebar)
        .getByRole("link", { name: "Docs" })
        .getAttribute("aria-current"),
    ).toBeNull()
    cleanup()

    mocks.pathname = "/build/plans/annual"
    render(<BuildNav />)
    const nestedSidebar = screen.getByRole("navigation", { name: "Build" })
    expect(
      within(nestedSidebar)
        .getByRole("link", { name: "Subscriptions" })
        .getAttribute("aria-current"),
    ).toBe("page")
  })

  test("closes the mobile menu when a link is followed", () => {
    render(<BuildNav />)
    fireEvent.click(screen.getByRole("button", { name: "Open menu" }))
    const menu = screen.getByRole("navigation", { name: "Build menu" })
    fireEvent.click(within(menu).getByRole("link", { name: "Models" }))
    expect(
      document.querySelector("#build-site-menu")?.hasAttribute("hidden"),
    ).toBe(true)
  })
})
