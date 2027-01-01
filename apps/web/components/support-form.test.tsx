// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, test, vi } from "vitest"

import { expectNoAxeViolations } from "@/test/a11y"

import { SupportForm } from "./support-form"

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

function bodyText(body: BodyInit | null | undefined): string {
  return typeof body === "string" ? body : ""
}

function fillValidForm(): void {
  fireEvent.change(screen.getByLabelText(/email/iu), {
    target: { value: "austin@example.com" },
  })
  fireEvent.change(screen.getByLabelText(/message/iu), {
    target: {
      value: "Please help me connect to the UMCP server.",
    },
  })
  fireEvent.change(screen.getByLabelText(/what do you need help with/iu), {
    target: { value: "umcp" },
  })
}

describe("SupportForm", () => {
  test("renders accessible fields for build, umcp, and account", async () => {
    const { container } = render(<SupportForm />)

    expect(screen.getByLabelText(/what do you need help with/iu)).toBeTruthy()
    expect(screen.getByLabelText(/email/iu)).toBeTruthy()
    expect(screen.getByLabelText(/message/iu)).toBeTruthy()
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["Build", "UMCP", "Account"])
    await expectNoAxeViolations(container)
  })

  test("shows validation errors and does not submit invalid input", async () => {
    const fetchMock = vi.fn<typeof fetch>()
    vi.stubGlobal("fetch", fetchMock)
    render(<SupportForm />)

    fireEvent.click(screen.getByRole("button", { name: /send request/iu }))

    expect(await screen.findByText("Enter your email address.")).toBeTruthy()
    expect(
      screen.getByText("Tell us a bit more (at least 10 characters)."),
    ).toBeTruthy()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  test("submits typed values and shows success", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ ok: true }))
    vi.stubGlobal("fetch", fetchMock)
    render(<SupportForm />)

    fillValidForm()
    fireEvent.click(screen.getByRole("button", { name: /send request/iu }))

    const status = await screen.findByRole("status")
    expect(status.textContent).toContain("your message is on its way")
    expect(fetchMock).toHaveBeenCalledOnce()
    const call = fetchMock.mock.calls[0]
    expect(call).toBeDefined()
    const [url, init] = call!
    expect(url).toBe("/api/support")
    expect(init?.method).toBe("POST")
    const headers = new Headers(init?.headers)
    expect(headers.get("Content-Type")).toBe("application/json")
    expect(headers.get("Idempotency-Key")).toMatch(/^[0-9a-f-]{36}$/u)
    const body: unknown = JSON.parse(bodyText(init?.body))
    expect(body).toEqual({
      topic: "umcp",
      email: "austin@example.com",
      message: "Please help me connect to the UMCP server.",
    })
    expect(screen.getByLabelText<HTMLInputElement>(/email/iu).value).toBe("")
  })

  test("shows a pending state while the request is in flight", async () => {
    let resolveResponse: ((response: Response) => void) | undefined
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveResponse = resolve
        }),
    )
    vi.stubGlobal("fetch", fetchMock)
    render(<SupportForm />)

    fillValidForm()
    fireEvent.click(screen.getByRole("button", { name: /send request/iu }))

    const pendingButton = await screen.findByRole("button", {
      name: /sending/iu,
    })
    expect(pendingButton).toHaveProperty("disabled", true)
    expect(pendingButton.getAttribute("aria-busy")).toBe("true")

    resolveResponse?.(jsonResponse({ ok: true }))
    await screen.findByRole("status")
  })

  test("keeps the input and shows the server error on failure", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        {
          ok: false,
          code: "send_failed",
          error: "Could not send your message. Try again in a moment.",
        },
        502,
      ),
    )
    vi.stubGlobal("fetch", fetchMock)
    render(<SupportForm />)

    fillValidForm()
    fireEvent.click(screen.getByRole("button", { name: /send request/iu }))

    expect(
      await screen.findByText(
        "Could not send your message. Try again in a moment.",
      ),
    ).toBeTruthy()
    expect(screen.getByLabelText<HTMLInputElement>(/email/iu).value).toBe(
      "austin@example.com",
    )
  })

  test("shows a generic error when the response is malformed", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ nope: true }))
    vi.stubGlobal("fetch", fetchMock)
    render(<SupportForm />)

    fillValidForm()
    fireEvent.click(screen.getByRole("button", { name: /send request/iu }))

    const alert = await screen.findByRole("alert")
    expect(alert.textContent).toBe(
      "Something went wrong. Try again in a moment.",
    )
  })
})
