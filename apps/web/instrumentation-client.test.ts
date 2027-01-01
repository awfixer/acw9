import { describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  initBotId:
    vi.fn<
      (config: { protect: Array<{ path: string; method: string }> }) => void
    >(),
}))

vi.mock("botid/client/core", () => ({
  initBotId: mocks.initBotId,
}))

describe("BotID client instrumentation", () => {
  test("attaches protection to API mutations", async () => {
    await import("./instrumentation-client")

    const config = mocks.initBotId.mock.calls[0]?.[0]

    expect(mocks.initBotId).toHaveBeenCalledOnce()
    expect(config).toEqual({
      protect: [
        {
          path: "/api/*",
          method: "POST",
        },
      ],
    })
  })
})
