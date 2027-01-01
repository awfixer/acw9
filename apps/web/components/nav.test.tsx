// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react"
import type { AnchorHTMLAttributes, ReactNode } from "react"
import { afterEach, beforeAll, describe, expect, test, vi } from "vitest"

import { expectNoAxeViolations } from "../test/a11y"
import Nav from "./nav"

const mocks = vi.hoisted(() => ({
  push: vi.fn<(path: string) => void>(),
  refresh: vi.fn<() => void>(),
  setTheme: vi.fn<(theme: string) => void>(),
  pathname: "/",
}))

vi.mock("next/navigation", () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({ push: mocks.push, refresh: mocks.refresh }),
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

vi.mock("next-themes", () => ({
  useTheme: () => ({ resolvedTheme: "dark", setTheme: mocks.setTheme }),
}))

vi.mock("./lazy-auth-controls", () => {
  function MockAuthControls({ onNavigate }: { onNavigate: () => void }) {
    return (
      <>
        <button type="button" onClick={onNavigate}>
          Sign in
        </button>
        <button type="button" onClick={onNavigate}>
          Sign up
        </button>
      </>
    )
  }
  return { LazyAuthControls: MockAuthControls }
})

beforeAll(() => {
  if (typeof HTMLDialogElement.prototype.showModal !== "function") {
    HTMLDialogElement.prototype.showModal = showModalStub
  }
  if (typeof HTMLDialogElement.prototype.close !== "function") {
    HTMLDialogElement.prototype.close = closeStub
  }
  window.matchMedia = vi.fn<(query: string) => MediaQueryList>((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn<() => void>(),
    removeListener: vi.fn<() => void>(),
    addEventListener: vi.fn<() => void>(),
    removeEventListener: vi.fn<() => void>(),
    dispatchEvent: vi.fn<() => boolean>(() => true),
  }))
})

function showModalStub(this: HTMLDialogElement) {
  this.setAttribute("open", "")
}

function closeStub(this: HTMLDialogElement) {
  this.removeAttribute("open")
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  mocks.pathname = "/"
  localStorage.clear()
  document.documentElement.className = ""
})

describe("<Nav />", () => {
  test("opens the drawer with auth controls and no axe violations", async () => {
    const { container } = render(<Nav />)
    fireEvent.click(screen.getByRole("button", { name: "Open menu — Home" }))
    expect(await screen.findByRole("button", { name: "Sign in" })).toBeDefined()
    expect(await screen.findByRole("button", { name: "Sign up" })).toBeDefined()
    expect(
      screen
        .getByRole("link", { name: "1. Home" })
        .getAttribute("aria-current"),
    ).toBe("page")
    await expectNoAxeViolations(container)
  })

  test("closes the drawer when an auth control navigates", async () => {
    render(<Nav />)
    fireEvent.click(screen.getByRole("button", { name: "Open menu — Home" }))
    const dialog = document.querySelector("#site-nav-dialog")
    expect(dialog?.hasAttribute("open")).toBe(true)
    fireEvent.click(await screen.findByRole("button", { name: "Sign in" }))
    expect(dialog?.hasAttribute("open")).toBe(false)
  })

  test("moves focus into the info pane and restores it on close", () => {
    render(<Nav />)
    fireEvent.click(screen.getByRole("button", { name: "Open menu — Home" }))
    fireEvent.click(screen.getByRole("button", { name: "Info" }))
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Close info" }),
    )
    fireEvent.click(screen.getByRole("button", { name: "Close info" }))
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: "Info" }),
    )
  })

  test("toggles the theme through next-themes", () => {
    render(<Nav />)
    fireEvent.click(
      screen.getAllByRole("button", { name: "Toggle dark mode" })[0]!,
    )
    expect(mocks.setTheme).toHaveBeenCalledWith("light")
  })

  test("signs out through the provided handler and returns home", async () => {
    const onSignOut = vi.fn<() => Promise<void>>().mockResolvedValue()
    render(<Nav signedIn onSignOut={onSignOut} />)
    fireEvent.click(screen.getByRole("button", { name: "Open menu — Home" }))
    expect(
      screen.getByRole("link", { name: "Dashboard" }).getAttribute("href"),
    ).toBe("/account")
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }))
    await waitFor(() => {
      expect(onSignOut).toHaveBeenCalledTimes(1)
    })
    await waitFor(() => {
      expect(mocks.push).toHaveBeenCalledWith("/")
    })
    expect(mocks.refresh).toHaveBeenCalledTimes(1)
  })
})
