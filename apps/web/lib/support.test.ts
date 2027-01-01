import { describe, expect, test } from "vitest"
import * as v from "valibot"

import {
  SUPPORT_TOPICS,
  SupportRequestSchema,
  SupportResponseSchema,
  supportFieldErrorsFrom,
} from "./support"

describe("SupportRequestSchema", () => {
  test.each(SUPPORT_TOPICS)("accepts a valid request for %s", (topic) => {
    const parsed = v.safeParse(SupportRequestSchema, {
      topic,
      email: "austin@example.com",
      message: "Please help me with this issue.",
    })
    expect(parsed.success).toBe(true)
  })

  test("trims surrounding whitespace from email and message", () => {
    expect(
      v.parse(SupportRequestSchema, {
        topic: "build",
        email: "  austin@example.com  ",
        message: "  Please help me with this issue.  ",
      }),
    ).toEqual({
      topic: "build",
      email: "austin@example.com",
      message: "Please help me with this issue.",
    })
  })

  test("rejects an unknown topic", () => {
    const parsed = v.safeParse(SupportRequestSchema, {
      topic: "billing",
      email: "austin@example.com",
      message: "Please help me with this issue.",
    })
    expect(parsed.success).toBe(false)
  })

  test("rejects an invalid email", () => {
    const parsed = v.safeParse(SupportRequestSchema, {
      topic: "account",
      email: "not-an-email",
      message: "Please help me with this issue.",
    })
    expect(parsed.success).toBe(false)
  })

  test("rejects a short message", () => {
    const parsed = v.safeParse(SupportRequestSchema, {
      topic: "umcp",
      email: "austin@example.com",
      message: "  short  ",
    })
    expect(parsed.success).toBe(false)
  })

  test("rejects a message over 5000 characters", () => {
    const parsed = v.safeParse(SupportRequestSchema, {
      topic: "umcp",
      email: "austin@example.com",
      message: "a".repeat(5001),
    })
    expect(parsed.success).toBe(false)
  })
})

describe("supportFieldErrorsFrom", () => {
  test("returns messages keyed by field for invalid input", () => {
    expect(
      supportFieldErrorsFrom({ topic: "nope", email: "x", message: "" }),
    ).toEqual({
      topic: "Choose what you need help with.",
      email: "Enter a valid email address.",
      message: "Tell us a bit more (at least 10 characters).",
    })
  })

  test("returns no errors for valid input", () => {
    expect(
      supportFieldErrorsFrom({
        topic: "build",
        email: "austin@example.com",
        message: "Please help me with this issue.",
      }),
    ).toEqual({})
  })
})

describe("SupportResponseSchema", () => {
  test("accepts success and error responses", () => {
    expect(v.safeParse(SupportResponseSchema, { ok: true }).success).toBe(true)
    expect(
      v.safeParse(SupportResponseSchema, {
        ok: false,
        code: "send_failed",
        error: "Could not send your message.",
        fieldErrors: { email: "Enter a valid email address." },
      }).success,
    ).toBe(true)
  })

  test("rejects unknown error codes", () => {
    expect(
      v.safeParse(SupportResponseSchema, {
        ok: false,
        code: "teapot",
        error: "nope",
      }).success,
    ).toBe(false)
  })
})
