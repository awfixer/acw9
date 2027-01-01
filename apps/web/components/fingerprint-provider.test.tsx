// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react"
import type { ReactNode } from "react"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

type TestAgent = {
  get: (options?: Record<string, unknown>) => Promise<unknown>
  collect: (options?: Record<string, unknown>) => Promise<unknown>
}

type TestCustomAgent = {
  start: (options: Record<string, unknown>) => TestAgent
}

const mocks = vi.hoisted(() => {
  const get = vi.fn<(options?: Record<string, unknown>) => Promise<unknown>>(
    () => Promise.resolve({ event_id: "event-1", visitor_id: "visitor-1" }),
  )
  const collect = vi.fn<
    (options?: Record<string, unknown>) => Promise<unknown>
  >(() => Promise.resolve({ data: "collected" }))
  const agent: TestAgent = { get, collect }
  const start = vi.fn<(options: Record<string, unknown>) => TestAgent>(
    () => agent,
  )
  return {
    providerProps: [] as Array<{
      apiKey: string
      region: string
      endpoints: string[]
      customAgent: TestCustomAgent
      children?: ReactNode
    }>,
    get,
    collect,
    start,
    agent,
  }
})

vi.mock("@fingerprint/react", () => ({
  Fingerprint: { start: mocks.start },
  FingerprintProvider: (props: {
    apiKey: string
    region: string
    endpoints: string[]
    customAgent: TestCustomAgent
    children?: ReactNode
  }) => {
    mocks.providerProps.push(props)
    return props.children
  },
}))

vi.mock("./fingerprint-identify", () => ({
  FingerprintIdentify: () => <span data-fingerprint-identify />,
}))

beforeEach(() => {
  mocks.providerProps.length = 0
  mocks.get.mockClear()
  mocks.collect.mockClear()
  mocks.start.mockClear()
  delete process.env.NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY
  delete process.env.NEXT_PUBLIC_FINGERPRINT_ENDPOINTS
  vi.resetModules()
})

afterEach(() => {
  cleanup()
  delete process.env.NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY
  delete process.env.NEXT_PUBLIC_FINGERPRINT_ENDPOINTS
})

describe("Fingerprint client provider", () => {
  test("initializes the React SDK with the public key, us region, and custom endpoint", async () => {
    const { FingerprintClientProvider } = await import("./fingerprint-provider")

    render(
      <FingerprintClientProvider>
        <span>child content</span>
      </FingerprintClientProvider>,
    )

    expect(screen.getByText("child content")).toBeDefined()
    expect(document.querySelector("[data-fingerprint-identify]")).not.toBeNull()
    expect(mocks.providerProps).toHaveLength(1)
    expect(mocks.providerProps[0]).toMatchObject({
      apiKey: "EFoYzwVHqc3HwcgABv8u",
      region: "us",
      endpoints: ["https://9.acw.rest"],
    })
  })

  test("lets a deployment override the public API key and endpoint", async () => {
    process.env.NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY = "override-key"
    process.env.NEXT_PUBLIC_FINGERPRINT_ENDPOINTS = "https://metrics.example"
    const { FingerprintClientProvider } = await import("./fingerprint-provider")

    render(
      <FingerprintClientProvider>
        <span>child content</span>
      </FingerprintClientProvider>,
    )

    expect(mocks.providerProps[0]).toMatchObject({
      apiKey: "override-key",
      region: "us",
      endpoints: ["https://metrics.example"],
    })
  })

  test("defers starting the agent until the first request and reuses it", async () => {
    const { FingerprintClientProvider } = await import("./fingerprint-provider")

    render(
      <FingerprintClientProvider>
        <span>child content</span>
      </FingerprintClientProvider>,
    )

    const customAgent = mocks.providerProps[0]?.customAgent
    expect(customAgent).toBeDefined()
    expect(mocks.start).not.toHaveBeenCalled()

    const agent = customAgent?.start({ apiKey: "test-key" })
    expect(mocks.start).not.toHaveBeenCalled()

    await agent?.get({ tag: "first" })
    expect(mocks.start).toHaveBeenCalledWith({ apiKey: "test-key" })
    expect(mocks.get).toHaveBeenCalledWith({ tag: "first" })

    await agent?.get({ tag: "second" })
    await agent?.collect({ tag: "third" })
    expect(mocks.start).toHaveBeenCalledOnce()
    expect(mocks.collect).toHaveBeenCalledWith({ tag: "third" })
  })
})
