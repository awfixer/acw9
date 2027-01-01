import * as v from "valibot"
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  checkBotId: vi.fn<() => Promise<{ isBot: boolean }>>(),
  resendConstructor: vi.fn<(apiKey: string) => void>(),
  send: vi.fn<
    (
      payload: unknown,
      options: unknown,
    ) => Promise<{
      data: { id: string } | null
      error: { message: string } | null
    }>
  >(),
}))

vi.mock("botid/server", () => ({
  checkBotId: mocks.checkBotId,
}))

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: mocks.send }
    constructor(apiKey: string) {
      mocks.resendConstructor(apiKey)
    }
  },
}))

import { POST } from "./route"

let ipCounter = 0

function nextIp(): string {
  ipCounter += 1
  return `198.51.100.${ipCounter}`
}

const validBody = {
  topic: "umcp",
  email: "austin@example.com",
  message: "Please help me connect to the UMCP server.",
}

function makeRequest(
  body: unknown = validBody,
  {
    origin = "https://acw.rest",
    ip = nextIp(),
    idempotencyKey = "test-key-12345",
  }: { origin?: string | null; ip?: string; idempotencyKey?: string } = {},
) {
  const headers = new Headers({
    "content-type": "application/json",
    "x-forwarded-for": ip,
  })
  if (origin !== null) headers.set("origin", origin)
  if (idempotencyKey) headers.set("idempotency-key", idempotencyKey)

  return new Request("https://acw.rest/api/support", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  })
}

beforeEach(() => {
  mocks.checkBotId.mockReset()
  mocks.checkBotId.mockResolvedValue({ isBot: false })
  mocks.resendConstructor.mockReset()
  mocks.send.mockReset()
  mocks.send.mockResolvedValue({ data: { id: "email-1" }, error: null })
  vi.stubEnv("RESEND_API_KEY", "re_test_key")
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe("POST /api/support", () => {
  test("rejects cross-origin requests before doing anything else", async () => {
    const response = await POST(
      makeRequest(validBody, { origin: "https://evil.example" }),
    )

    expect(response.status).toBe(403)
    await expect(response.json()).resolves.toEqual({
      ok: false,
      code: "forbidden",
      error: "Cross-origin requests are not allowed.",
    })
    expect(mocks.checkBotId).not.toHaveBeenCalled()
    expect(mocks.send).not.toHaveBeenCalled()
  })

  test("rejects requests without an origin", async () => {
    const response = await POST(makeRequest(validBody, { origin: null }))

    expect(response.status).toBe(403)
    expect(mocks.send).not.toHaveBeenCalled()
  })

  test("rejects bots", async () => {
    mocks.checkBotId.mockResolvedValue({ isBot: true })

    const response = await POST(makeRequest())

    expect(response.status).toBe(403)
    await expect(response.json()).resolves.toEqual({
      ok: false,
      code: "forbidden",
      error: "Access denied.",
    })
    expect(mocks.send).not.toHaveBeenCalled()
  })

  test("returns field errors for invalid input", async () => {
    const response = await POST(
      makeRequest({ topic: "nope", email: "bad", message: "short" }),
    )

    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toEqual({
      ok: false,
      code: "invalid",
      error: "Check the form and try again.",
      fieldErrors: {
        topic: "Choose what you need help with.",
        email: "Enter a valid email address.",
        message: "Tell us a bit more (at least 10 characters).",
      },
    })
    expect(mocks.send).not.toHaveBeenCalled()
  })

  test("rejects malformed JSON", async () => {
    const request = new Request("https://acw.rest/api/support", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://acw.rest",
        "x-forwarded-for": nextIp(),
      },
      body: "{",
    })

    const response = await POST(request)

    expect(response.status).toBe(400)
    expect(mocks.send).not.toHaveBeenCalled()
  })

  test("fails closed when RESEND_API_KEY is missing", async () => {
    vi.stubEnv("RESEND_API_KEY", "")
    vi.spyOn(console, "error").mockImplementation(() => {})

    const response = await POST(makeRequest())

    expect(response.status).toBe(503)
    await expect(response.json()).resolves.toEqual({
      ok: false,
      code: "not_configured",
      error: "Support email is not configured yet. Try again later.",
    })
    expect(mocks.send).not.toHaveBeenCalled()
  })

  test("rejects an invalid idempotency key", async () => {
    const response = await POST(
      makeRequest(validBody, { idempotencyKey: "bad key!" }),
    )

    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toEqual({
      ok: false,
      code: "invalid",
      error: "Invalid request.",
    })
    expect(mocks.send).not.toHaveBeenCalled()
  })

  test("sends the request to support@acw.rest through Resend", async () => {
    const response = await POST(
      makeRequest({
        topic: "umcp",
        email: "  austin@example.com ",
        message: "Please help <script>alert(1)</script> with UMCP.",
      }),
    )

    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    await expect(response.json()).resolves.toEqual({ ok: true })
    expect(mocks.resendConstructor).toHaveBeenCalledExactlyOnceWith(
      "re_test_key",
    )
    expect(mocks.send).toHaveBeenCalledExactlyOnceWith(
      {
        from: "ACW Support <support@acw.rest>",
        to: ["support@acw.rest"],
        replyTo: "austin@example.com",
        subject: "[UMCP] Support request from austin@example.com",
        text: "Topic: UMCP\nFrom: austin@example.com\n\nPlease help <script>alert(1)</script> with UMCP.\n",
        html: [
          "<p><strong>Topic:</strong> UMCP</p>",
          "<p><strong>From:</strong> austin@example.com</p>",
          '<p style="white-space: pre-wrap">Please help &lt;script&gt;alert(1)&lt;/script&gt; with UMCP.</p>',
        ].join("\n"),
      },
      { idempotencyKey: "support/test-key-12345" },
    )
  })

  test("generates an idempotency key when the header is absent", async () => {
    const response = await POST(makeRequest(validBody, { idempotencyKey: "" }))

    expect(response.status).toBe(200)
    expect(mocks.send).toHaveBeenCalledOnce()
    const call = mocks.send.mock.calls[0]
    expect(call).toBeDefined()
    const parsedOptions = v.safeParse(
      v.object({
        idempotencyKey: v.pipe(
          v.string(),
          v.regex(/^support\/[0-9a-f-]{36}$/u),
        ),
      }),
      call![1],
    )
    expect(parsedOptions.success).toBe(true)
  })

  test("returns a generic error when Resend rejects the send", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    mocks.send.mockResolvedValue({
      data: null,
      error: { message: "provider exploded" },
    })

    const response = await POST(makeRequest())

    expect(response.status).toBe(502)
    const body: unknown = await response.json()
    expect(body).toEqual({
      ok: false,
      code: "send_failed",
      error: "Could not send your message. Try again in a moment.",
    })
    expect(JSON.stringify(body)).not.toContain("provider exploded")
  })

  test("returns a generic error when the Resend call throws", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    mocks.send.mockRejectedValue(new Error("network down"))

    const response = await POST(makeRequest())

    expect(response.status).toBe(502)
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      code: "send_failed",
    })
  })

  test("rate limits repeated requests from the same IP", async () => {
    const ip = nextIp()

    const responses = await Promise.all(
      Array.from({ length: 5 }, async () =>
        POST(makeRequest(validBody, { ip })),
      ),
    )
    expect(responses.map((response) => response.status)).toEqual([
      200, 200, 200, 200, 200,
    ])

    const limited = await POST(makeRequest(validBody, { ip }))
    expect(limited.status).toBe(429)
    expect(limited.headers.get("retry-after")).toMatch(/^\d+$/u)
    await expect(limited.json()).resolves.toEqual({
      ok: false,
      code: "rate_limited",
      error: "Too many requests. Try again in a few minutes.",
    })
    expect(mocks.send).toHaveBeenCalledTimes(5)
  })
})
