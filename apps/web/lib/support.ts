import * as v from "valibot"

export const SUPPORT_TOPICS = ["build", "umcp", "account"] as const

export type SupportTopic = (typeof SUPPORT_TOPICS)[number]

export const SUPPORT_TOPIC_LABELS: Record<SupportTopic, string> = {
  build: "Build",
  umcp: "UMCP",
  account: "Account",
}

export const SupportRequestSchema = v.object({
  topic: v.picklist(SUPPORT_TOPICS, "Choose what you need help with."),
  email: v.pipe(
    v.string("Enter your email address."),
    v.trim(),
    v.minLength(1, "Enter your email address."),
    v.maxLength(254, "Use 254 characters or fewer."),
    v.email("Enter a valid email address."),
  ),
  message: v.pipe(
    v.string("Enter a message."),
    v.trim(),
    v.minLength(10, "Tell us a bit more (at least 10 characters)."),
    v.maxLength(5000, "Use 5000 characters or fewer."),
  ),
})

export type SupportRequest = v.InferOutput<typeof SupportRequestSchema>

export const SupportFieldErrorsSchema = v.partial(
  v.object({
    topic: v.string(),
    email: v.string(),
    message: v.string(),
  }),
)

export type SupportFieldErrors = v.InferOutput<typeof SupportFieldErrorsSchema>

export const SUPPORT_ERROR_CODES = [
  "invalid",
  "forbidden",
  "rate_limited",
  "not_configured",
  "send_failed",
] as const

export type SupportErrorCode = (typeof SUPPORT_ERROR_CODES)[number]

export const SupportResponseSchema = v.variant("ok", [
  v.object({ ok: v.literal(true) }),
  v.object({
    ok: v.literal(false),
    code: v.picklist(SUPPORT_ERROR_CODES),
    error: v.string(),
    fieldErrors: v.optional(SupportFieldErrorsSchema),
  }),
])

export type SupportResponse = v.InferOutput<typeof SupportResponseSchema>

export function supportFieldErrorsFrom(input: unknown): SupportFieldErrors {
  const parsed = v.safeParse(SupportRequestSchema, input)
  if (parsed.success) return {}
  const { nested } = v.flatten(parsed.issues)
  return {
    topic: nested?.topic?.[0],
    email: nested?.email?.[0],
    message: nested?.message?.[0],
  }
}
