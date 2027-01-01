import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  checkBotId: vi.fn<() => Promise<{ isBot: boolean }>>(),
}))

vi.mock("botid/server", () => ({
  checkBotId: mocks.checkBotId,
}))

import { POST } from "./route"

beforeEach(() => {
  mocks.checkBotId.mockReset()
})

describe("POST /api/botid", () => {
  test("rejects bots with a 403 response", async () => {
    mocks.checkBotId.mockResolvedValue({ isBot: true })

    const response = await POST()

    expect(mocks.checkBotId).toHaveBeenCalledExactlyOnceWith()
    expect(response.status).toBe(403)
    await expect(response.json()).resolves.toEqual({ error: "Access denied" })
  })

  test("allows verified humans through", async () => {
    mocks.checkBotId.mockResolvedValue({ isBot: false })

    const response = await POST()

    expect(mocks.checkBotId).toHaveBeenCalledExactlyOnceWith()
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({ ok: true })
  })
})
