// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, test, vi, type Mock } from "vitest"

import { expectNoAxeViolations } from "../../../../test/a11y"
import { ThemeCycle } from "./theme-cycle"

const mocks = vi.hoisted(() => {
  const state: {
    setTheme: Mock<(theme: string) => void>
    theme: string | undefined
  } = {
    setTheme: vi.fn<(theme: string) => void>(),
    theme: "system",
  }
  return state
})

vi.mock("next-themes", () => ({
  useTheme: () => ({ setTheme: mocks.setTheme, theme: mocks.theme }),
}))

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
  mocks.theme = "system"
})

describe("<ThemeCycle />", () => {
  test("cycles system to light and is axe-clean", async () => {
    const { container } = render(<ThemeCycle />)
    const button = screen.getByRole("button", { name: "Toggle theme" })
    fireEvent.click(button)
    expect(mocks.setTheme).toHaveBeenCalledWith("light")
    expect(mocks.setTheme).toHaveBeenCalledTimes(1)
    await expectNoAxeViolations(container)
  })

  test("cycles light to dark", () => {
    mocks.theme = "light"
    render(<ThemeCycle />)
    fireEvent.click(screen.getByRole("button", { name: "Toggle theme" }))
    expect(mocks.setTheme).toHaveBeenCalledWith("dark")
  })

  test("cycles dark to system", () => {
    mocks.theme = "dark"
    render(<ThemeCycle />)
    fireEvent.click(screen.getByRole("button", { name: "Toggle theme" }))
    expect(mocks.setTheme).toHaveBeenCalledWith("system")
  })

  test("falls back to system for an unknown theme", () => {
    mocks.theme = undefined
    render(<ThemeCycle />)
    fireEvent.click(screen.getByRole("button", { name: "Toggle theme" }))
    expect(mocks.setTheme).toHaveBeenCalledWith("light")
  })
})
