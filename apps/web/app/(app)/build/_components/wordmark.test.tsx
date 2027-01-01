// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, test } from "vitest"

import { expectNoAxeViolations } from "../../../../test/a11y"
import { Wordmark } from "./wordmark"

afterEach(() => {
  cleanup()
})

function order(): string[] {
  return screen
    .getAllByRole("button", { name: /position \d of 5/u })
    .map((button) => button.getAttribute("aria-label") ?? "")
}

describe("<Wordmark />", () => {
  test("renders five draggable letters with axe-clean controls", async () => {
    const { container } = render(<Wordmark />)
    expect(
      screen.getAllByRole("button", { name: /position \d of 5/u }),
    ).toHaveLength(5)
    await expectNoAxeViolations(container)
  })

  test("picks up, moves, and drops a letter with the keyboard", () => {
    render(<Wordmark />)
    const first = screen.getByRole("button", {
      name: "b, position 1 of 5",
    })
    first.focus()
    fireEvent.keyDown(first, { key: " " })
    expect(first.getAttribute("aria-pressed")).toBe("true")
    expect(screen.getByRole("status").textContent).toBe(
      "Picked up b at position 1",
    )

    fireEvent.keyDown(first, { key: "ArrowRight" })
    const moved = screen.getByRole("button", { name: "b, position 2 of 5" })
    expect(moved.getAttribute("aria-pressed")).toBe("true")
    expect(order()).toEqual([
      "u, position 1 of 5",
      "b, position 2 of 5",
      "i, position 3 of 5",
      "l, position 4 of 5",
      "d, position 5 of 5",
    ])

    fireEvent.keyDown(moved, { key: " " })
    expect(moved.getAttribute("aria-pressed")).toBe("false")
    expect(screen.getByRole("status").textContent).toBe(
      "Dropped b at position 2",
    )
  })

  test("moves with Alt and Arrow, and Escape cancels a pick", () => {
    render(<Wordmark />)
    const first = screen.getByRole("button", {
      name: "b, position 1 of 5",
    })
    fireEvent.keyDown(first, { key: "ArrowRight", altKey: true })
    expect(order()[1]).toBe("b, position 2 of 5")

    const moved = screen.getByRole("button", { name: "b, position 2 of 5" })
    fireEvent.keyDown(moved, { key: " " })
    fireEvent.keyDown(moved, { key: "ArrowRight" })
    expect(order()[2]).toBe("b, position 3 of 5")
    fireEvent.keyDown(
      screen.getByRole("button", { name: "b, position 3 of 5" }),
      { key: "Escape" },
    )
    expect(order()[1]).toBe("b, position 2 of 5")
    expect(screen.getByRole("status").textContent).toMatch(/^Cancelled\./u)
  })

  test("drags a letter onto a new position", () => {
    render(<Wordmark />)
    const first = screen.getByRole("button", {
      name: "b, position 1 of 5",
    })
    const second = screen.getByRole("button", {
      name: "u, position 2 of 5",
    })
    first.setPointerCapture = () => {}
    first.hasPointerCapture = () => false
    first.releasePointerCapture = () => {}
    const rect = (left: number, right: number) =>
      ({
        bottom: 100,
        height: 100,
        left,
        right,
        top: 0,
        width: 100,
        x: left,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect
    first.getBoundingClientRect = () => rect(0, 100)
    second.getBoundingClientRect = () => rect(100, 200)

    fireEvent.pointerDown(first, {
      button: 0,
      clientX: 10,
      clientY: 10,
      pointerId: 1,
      pointerType: "mouse",
    })
    fireEvent.pointerMove(first, {
      clientX: 160,
      clientY: 10,
      pointerId: 1,
      pointerType: "mouse",
    })
    fireEvent.pointerUp(first, {
      clientX: 160,
      clientY: 10,
      pointerId: 1,
      pointerType: "mouse",
    })
    expect(order()[1]).toBe("b, position 2 of 5")
    expect(screen.getByRole("status").textContent).toBe(
      "Dropped b at position 2",
    )
  })
})
