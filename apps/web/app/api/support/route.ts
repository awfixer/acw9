import { checkBotId } from "botid/server"
import { NextResponse } from "next/server"
import { Resend } from "resend"
import * as v from "valibot"

import { createRateLimiter } from "@/lib/rate-limit"
import {
  SUPPORT_TOPIC_LABELS,
  SupportRequestSchema,
  type SupportFieldErrors,
  type SupportResponse,
} from "@/lib/support"

const SUPPORT_TO = "support@acw.rest"
const SUPPORT_FROM = "ACW Support <support@acw.rest>"
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{8,128}$/u

const supportRateLimiter = createRateLimiter({
  limit: 5,
  windowMs: 10 * 60 * 1000,
})

function json(
  body: SupportResponse,
  status = 200,
  headers?: HeadersInit,
): NextResponse {
  const responseHeaders = new Headers(headers)
  responseHeaders.set("Cache-Control", "no-store")
  return NextResponse.json(body, { status, headers: responseHeaders })
}

function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin")
  if (origin === null || origin === "") return false
  try {
    return new URL(origin).origin === new URL(request.url).origin
  } catch {
    return false
  }
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")
  if (forwarded !== null && forwarded !== "") {
    const first = forwarded.split(",")[0]?.trim()
    if (first !== undefined && first !== "") return first
  }
  const realIp = request.headers.get("x-real-ip")?.trim()
  return realIp !== undefined && realIp !== "" ? realIp : "unknown"
}

function escapeHtml(value: string): string {
  return value.replaceAll(/[&<>"']/gu, (character) => {
    switch (character) {
      case "&":
        return "&amp;"
      case "<":
        return "&lt;"
      case ">":
        return "&gt;"
      case '"':
        return "&quot;"
      case "'":
        return "&#39;"
      default:
        return character
    }
  })
}

export async function POST(request: Request): Promise<NextResponse> {
  if (!isSameOrigin(request)) {
    return json(
      {
        ok: false,
        code: "forbidden",
        error: "Cross-origin requests are not allowed.",
      },
      403,
    )
  }

  const verification = await checkBotId()
  if (verification.isBot) {
    return json({ ok: false, code: "forbidden", error: "Access denied." }, 403)
  }

  const rateLimit = supportRateLimiter.check(clientIp(request))
  if (!rateLimit.allowed) {
    return json(
      {
        ok: false,
        code: "rate_limited",
        error: "Too many requests. Try again in a few minutes.",
      },
      429,
      { "Retry-After": String(rateLimit.retryAfterSeconds) },
    )
  }

  const payload: unknown = await request.json().catch(() => null)
  const parsed = v.safeParse(SupportRequestSchema, payload)
  if (!parsed.success) {
    const fieldErrors: SupportFieldErrors = {}
    for (const issue of parsed.issues) {
      const key = issue.path?.[0]?.key
      if (
        (key === "topic" || key === "email" || key === "message") &&
        fieldErrors[key] === undefined
      ) {
        fieldErrors[key] = issue.message
      }
    }
    return json(
      {
        ok: false,
        code: "invalid",
        error: "Check the form and try again.",
        fieldErrors,
      },
      400,
    )
  }

  const apiKey = process.env.RESEND_API_KEY
  if (apiKey === undefined || apiKey === "") {
    console.error("support email is not configured: missing RESEND_API_KEY")
    return json(
      {
        ok: false,
        code: "not_configured",
        error: "Support email is not configured yet. Try again later.",
      },
      503,
    )
  }

  const headerKey = request.headers.get("idempotency-key")?.trim()
  if (
    headerKey !== undefined &&
    headerKey !== "" &&
    !IDEMPOTENCY_KEY_PATTERN.test(headerKey)
  ) {
    return json({ ok: false, code: "invalid", error: "Invalid request." }, 400)
  }
  const idempotencyKey = `support/${
    headerKey !== undefined && headerKey !== ""
      ? headerKey
      : crypto.randomUUID()
  }`

  const supportRequest = parsed.output
  const topicLabel = SUPPORT_TOPIC_LABELS[supportRequest.topic]
  const fromEmail = supportRequest.email.replaceAll(/[\r\n]/gu, "")
  const subject = `[${topicLabel}] Support request from ${fromEmail}`
  const text = [
    `Topic: ${topicLabel}`,
    `From: ${supportRequest.email}`,
    "",
    supportRequest.message,
    "",
  ].join("\n")
  const html = [
    `<p><strong>Topic:</strong> ${escapeHtml(topicLabel)}</p>`,
    `<p><strong>From:</strong> ${escapeHtml(supportRequest.email)}</p>`,
    `<p style="white-space: pre-wrap">${escapeHtml(supportRequest.message)}</p>`,
  ].join("\n")

  try {
    const resend = new Resend(apiKey)
    const from =
      process.env.RESEND_FROM_EMAIL !== undefined &&
      process.env.RESEND_FROM_EMAIL !== ""
        ? process.env.RESEND_FROM_EMAIL
        : SUPPORT_FROM
    const { error } = await resend.emails.send(
      {
        from,
        to: [SUPPORT_TO],
        replyTo: supportRequest.email,
        subject,
        text,
        html,
      },
      { idempotencyKey },
    )

    if (error !== null && error !== undefined) {
      console.error("support email failed to send", error)
      return json(
        {
          ok: false,
          code: "send_failed",
          error: "Could not send your message. Try again in a moment.",
        },
        502,
      )
    }
  } catch (cause) {
    console.error("support email request threw", cause)
    return json(
      {
        ok: false,
        code: "send_failed",
        error: "Could not send your message. Try again in a moment.",
      },
      502,
    )
  }

  return json({ ok: true })
}
