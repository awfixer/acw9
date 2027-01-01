"use client"

import { useForm } from "@tanstack/react-form"
import { Button } from "@workspace/ui/components/button"
import { useRef, useState } from "react"
import * as v from "valibot"

import {
  SUPPORT_TOPIC_LABELS,
  SUPPORT_TOPICS,
  SupportRequestSchema,
  SupportResponseSchema,
  type SupportRequest,
} from "@/lib/support"

const defaultValues: SupportRequest = {
  topic: "build",
  email: "",
  message: "",
}

type Result =
  { kind: "idle" } | { kind: "success" } | { kind: "error"; message: string }

function errorMessage(errors: ReadonlyArray<unknown>): string | undefined {
  for (const error of errors) {
    if (typeof error === "string") return error
    if (
      typeof error === "object" &&
      error !== null &&
      "message" in error &&
      typeof error.message === "string"
    ) {
      return error.message
    }
  }
  return undefined
}

const selectIsSubmitting = (state: { isSubmitting: boolean }): boolean =>
  state.isSubmitting

const fieldClassName =
  "min-h-11 w-full rounded-lg border border-input bg-background px-3 py-2 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40"

export function SupportForm() {
  const idempotencyKeyRef = useRef("")
  const [result, setResult] = useState<Result>({ kind: "idle" })

  const form = useForm({
    defaultValues,
    listeners: {
      onChange: () => {
        idempotencyKeyRef.current = ""
      },
    },
    validators: {
      onChange: SupportRequestSchema,
      onSubmit: SupportRequestSchema,
    },
    onSubmit: async ({ value }) => {
      setResult({ kind: "idle" })
      if (!idempotencyKeyRef.current) {
        idempotencyKeyRef.current = crypto.randomUUID()
      }

      try {
        const response = await fetch("/api/support", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": idempotencyKeyRef.current,
          },
          body: JSON.stringify(value),
        })
        const body: unknown = await response.json().catch(() => null)
        const parsed = v.safeParse(SupportResponseSchema, body)

        if (!parsed.success) {
          setResult({
            kind: "error",
            message: "Something went wrong. Try again in a moment.",
          })
          return
        }

        if (!parsed.output.ok) {
          setResult({ kind: "error", message: parsed.output.error })
          return
        }

        if (!response.ok) {
          setResult({
            kind: "error",
            message: "Something went wrong. Try again in a moment.",
          })
          return
        }

        idempotencyKeyRef.current = ""
        form.reset()
        setResult({ kind: "success" })
      } catch {
        setResult({
          kind: "error",
          message:
            "Could not reach the server. Check your connection and try again.",
        })
      }
    },
  })

  return (
    <form
      className="flex w-full max-w-md flex-col gap-5 text-left"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        event.stopPropagation()
        void form.handleSubmit()
      }}
    >
      <form.Field name="topic">
        {(field) => {
          const error = errorMessage(field.state.meta.errors)
          const errorId =
            error === undefined ? undefined : `${field.name}-error`
          return (
            <div className="flex flex-col gap-2">
              <label
                htmlFor="support-topic"
                className="text-sm font-medium after:content-['_*']"
              >
                What do you need help with?
              </label>
              <select
                id="support-topic"
                name={field.name}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => {
                  const topic = SUPPORT_TOPICS.find(
                    (candidate) => candidate === event.target.value,
                  )
                  if (topic) field.handleChange(topic)
                }}
                required
                aria-invalid={error === undefined ? undefined : true}
                aria-describedby={errorId}
                className={fieldClassName}
              >
                {SUPPORT_TOPICS.map((topic) => (
                  <option key={topic} value={topic}>
                    {SUPPORT_TOPIC_LABELS[topic]}
                  </option>
                ))}
              </select>
              {error !== undefined && (
                <p
                  id={`${field.name}-error`}
                  role="alert"
                  className="text-sm text-destructive"
                >
                  {error}
                </p>
              )}
            </div>
          )
        }}
      </form.Field>

      <form.Field name="email">
        {(field) => {
          const error = errorMessage(field.state.meta.errors)
          const errorId =
            error === undefined ? undefined : `${field.name}-error`
          return (
            <div className="flex flex-col gap-2">
              <label
                htmlFor="support-email"
                className="text-sm font-medium after:content-['_*']"
              >
                Email
              </label>
              <input
                id="support-email"
                name={field.name}
                type="email"
                autoComplete="email"
                inputMode="email"
                spellCheck={false}
                required
                maxLength={254}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => {
                  field.handleChange(event.target.value)
                }}
                aria-invalid={error === undefined ? undefined : true}
                aria-describedby={errorId}
                className={fieldClassName}
              />
              {error !== undefined && (
                <p
                  id={`${field.name}-error`}
                  role="alert"
                  className="text-sm text-destructive"
                >
                  {error}
                </p>
              )}
            </div>
          )
        }}
      </form.Field>

      <form.Field name="message">
        {(field) => {
          const error = errorMessage(field.state.meta.errors)
          const errorId =
            error === undefined ? undefined : `${field.name}-error`
          return (
            <div className="flex flex-col gap-2">
              <label
                htmlFor="support-message"
                className="text-sm font-medium after:content-['_*']"
              >
                Message
              </label>
              <textarea
                id="support-message"
                name={field.name}
                rows={6}
                required
                minLength={10}
                maxLength={5000}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(event) => {
                  field.handleChange(event.target.value)
                }}
                aria-invalid={error === undefined ? undefined : true}
                aria-describedby={errorId}
                className={fieldClassName}
              />
              {error !== undefined && (
                <p
                  id={`${field.name}-error`}
                  role="alert"
                  className="text-sm text-destructive"
                >
                  {error}
                </p>
              )}
            </div>
          )
        }}
      </form.Field>

      {result.kind === "success" && (
        <output className="block text-sm">
          Thanks — your message is on its way. We&rsquo;ll reply to the email
          you gave us.
        </output>
      )}
      {result.kind === "error" && (
        <p role="alert" className="text-sm text-destructive">
          {result.message}
        </p>
      )}

      <form.Subscribe selector={selectIsSubmitting}>
        {(isSubmitting) => (
          <Button
            type="submit"
            size="lg"
            disabled={isSubmitting}
            aria-busy={isSubmitting || undefined}
            className="min-h-11 px-4 text-base"
          >
            {isSubmitting ? "Sending…" : "Send request"}
          </Button>
        )}
      </form.Subscribe>
    </form>
  )
}
