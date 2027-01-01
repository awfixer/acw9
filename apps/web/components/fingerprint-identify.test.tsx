// @vitest-environment jsdom
import { act, cleanup, render, waitFor } from "@testing-library/react"
import { afterEach, describe, expect, test, vi } from "vitest"

import { FINGERPRINT_IDENTIFY_DELAY_MS } from "./fingerprint-identify"

type VisitorResult =
  | {
      data: { event_id: string; visitor_id: string }
      error: undefined
    }
  | { data: undefined; error: Error }
  | { data: undefined; error: undefined }

const mocks = vi.hoisted<{
  result: VisitorResult
  options: { immediate: boolean } | undefined
  getData: ReturnType<
    typeof vi.fn<(options?: Record<string, unknown>) => Promise<unknown>>
  >
}>(() => ({
  result: {
    data: { event_id: "event-1", visitor_id: "visitor-1" },
    error: undefined,
  },
  options: undefined,
  getData: vi.fn<(options?: Record<string, unknown>) => Promise<unknown>>(() =>
    Promise.resolve({}),
  ),
}))

vi.mock("@fingerprint/react", () => ({
  useVisitorData: (options: { immediate: boolean }) => {
    mocks.options = options
    return { ...mocks.result, getData: mocks.getData }
  },
}))

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe("FingerprintIdentify", () => {
  test("logs the visitor id once without identifying immediately", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {})
    const { FingerprintIdentify } = await import("./fingerprint-identify")

    const { rerender } = render(<FingerprintIdentify />)

    await waitFor(() => {
      expect(log).toHaveBeenCalledWith("Visitor ID:", "visitor-1")
    })
    expect(mocks.options).toEqual({ immediate: false })
    expect(log).toHaveBeenCalledWith("Event ID:", "event-1")

    rerender(<FingerprintIdentify />)
    expect(
      log.mock.calls.filter((call) => call[0] === "Visitor ID:"),
    ).toHaveLength(1)
  })

  test("identifies on the first user interaction", async () => {
    mocks.result = { data: undefined, error: undefined }
    mocks.getData.mockResolvedValue({})
    const { FingerprintIdentify } = await import("./fingerprint-identify")

    render(<FingerprintIdentify />)
    expect(mocks.getData).not.toHaveBeenCalled()

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown"))
    })

    await waitFor(() => {
      expect(mocks.getData).toHaveBeenCalledOnce()
    })
  })

  test("identifies after the delay when there is no interaction", async () => {
    mocks.result = { data: undefined, error: undefined }
    mocks.getData.mockResolvedValue({})
    vi.useFakeTimers()
    const { FingerprintIdentify } = await import("./fingerprint-identify")

    render(<FingerprintIdentify />)
    expect(mocks.getData).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(FINGERPRINT_IDENTIFY_DELAY_MS)
    })

    expect(mocks.getData).toHaveBeenCalledOnce()
  })

  test("logs identification failures", async () => {
    mocks.result = {
      data: undefined,
      error: new Error("network down"),
    }
    const error = vi.spyOn(console, "error").mockImplementation(() => {})
    const { FingerprintIdentify } = await import("./fingerprint-identify")

    render(<FingerprintIdentify />)

    await waitFor(() => {
      expect(error).toHaveBeenCalledWith(
        "Fingerprint identification failed:",
        "network down",
      )
    })
  })
})
