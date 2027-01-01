import { createClerkClient } from "@clerk/backend"

import type { ApiEnv } from "./env"
import type { SubscriptionRecord } from "./subscription"

export type AuthenticatedUser = {
  userId: string
  clientId: string | null
  scopes: readonly string[]
}

export type AuthResult =
  | { status: "authenticated"; user: AuthenticatedUser }
  | { status: "unauthenticated" }
  | { status: "unavailable" }

export type SubscriptionLookup =
  | { status: "found"; subscription: SubscriptionRecord }
  | { status: "none" }
  | { status: "unavailable" }

export interface ClerkGateway {
  authenticate(request: Request): Promise<AuthResult>
  getSubscription(userId: string): Promise<SubscriptionLookup>
}

export type AuthRequestState =
  | {
      isAuthenticated: true
      toAuth: () => {
        userId: string
        clientId: string | null
        scopes: readonly string[]
      }
    }
  | {
      isAuthenticated: false
      reason?: string
      message?: string
    }

export type ClerkSdk = {
  authenticateRequest(request: Request): Promise<AuthRequestState>
  getUserSubscription(userId: string): Promise<SubscriptionRecord>
}

const UNAVAILABLE_AUTH_REASONS = new Set([
  "unexpected-error",
  "secret-key-invalid",
  "jwk-remote-failed-to-load",
])

function isAuthUnavailable(state: {
  reason?: string
  message?: string
}): boolean {
  if (
    typeof state.reason === "string" &&
    UNAVAILABLE_AUTH_REASONS.has(state.reason)
  ) {
    return true
  }
  return state.message?.startsWith("Error loading Clerk JWKS") ?? false
}

function hasCode(value: unknown, code: string): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    "code" in value &&
    value.code === code
  )
}

function isNoSubscriptionError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false
  if ("status" in error && error.status === 404) return true
  if (hasCode(error, "billing_not_enabled")) return true
  if (!("errors" in error) || !Array.isArray(error.errors)) return false
  return error.errors.some((item) => hasCode(item, "billing_not_enabled"))
}

export function createClerkGatewayFromSdk(sdk: ClerkSdk): ClerkGateway {
  return {
    async authenticate(request) {
      let state: AuthRequestState
      try {
        state = await sdk.authenticateRequest(request)
      } catch {
        return { status: "unavailable" }
      }

      if (!state.isAuthenticated) {
        return isAuthUnavailable(state)
          ? { status: "unavailable" }
          : { status: "unauthenticated" }
      }

      const auth = state.toAuth()
      return {
        status: "authenticated",
        user: {
          userId: auth.userId,
          clientId: auth.clientId,
          scopes: auth.scopes,
        },
      }
    },

    async getSubscription(userId) {
      try {
        const subscription = await sdk.getUserSubscription(userId)
        return {
          status: "found",
          subscription: {
            id: subscription.id,
            status: subscription.status,
            subscriptionItems: subscription.subscriptionItems.map((item) => ({
              status: item.status,
              plan:
                item.plan === null
                  ? null
                  : { slug: item.plan.slug, name: item.plan.name },
              periodEnd: item.periodEnd,
            })),
          },
        }
      } catch (error) {
        if (isNoSubscriptionError(error)) return { status: "none" }
        return { status: "unavailable" }
      }
    },
  }
}

export function createClerkGateway(env: ApiEnv): ClerkGateway {
  const client = createClerkClient({
    secretKey: env.clerkSecretKey,
    publishableKey: env.clerkPublishableKey,
  })

  return createClerkGatewayFromSdk({
    authenticateRequest: (request) =>
      client.authenticateRequest(request, { acceptsToken: "oauth_token" }),
    getUserSubscription: (userId) =>
      client.billing.getUserBillingSubscription(userId),
  })
}
