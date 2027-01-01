import { Elysia } from "elysia"

import type { AuthenticatedUser, ClerkGateway } from "./clerk"
import type { ApiEnv } from "./env"
import { summarizeSubscription, type SubscriptionSummary } from "./subscription"

const COMMON_HEADERS = {
  "cache-control": "no-store",
  pragma: "no-cache",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
} as const

export type AppDependencies = {
  env: ApiEnv
  clerk: ClerkGateway
}

function errorResponse(
  status: number,
  error: string,
  message: string,
  extraHeaders?: Readonly<Record<string, string>>,
): Response {
  return Response.json(
    { error, message },
    { status, headers: { ...COMMON_HEADERS, ...extraHeaders } },
  )
}

function jsonResponse(body: unknown): Response {
  return Response.json(body, { headers: COMMON_HEADERS })
}

function redirectResponse(location: string): Response {
  return new Response(null, {
    status: 302,
    headers: { ...COMMON_HEADERS, location },
  })
}

type AuthOutcome =
  { ok: true; user: AuthenticatedUser } | { ok: false; response: Response }

async function authenticate(
  clerk: ClerkGateway,
  env: ApiEnv,
  request: Request,
): Promise<AuthOutcome> {
  const authorization = request.headers.get("authorization")
  if (authorization === null || !/^Bearer\s+\S+$/iu.test(authorization)) {
    return {
      ok: false,
      response: errorResponse(
        401,
        "unauthorized",
        "Missing or malformed bearer token",
        { "www-authenticate": "Bearer" },
      ),
    }
  }

  const result = await clerk.authenticate(request)
  if (result.status === "unavailable") {
    return {
      ok: false,
      response: errorResponse(
        503,
        "auth_unavailable",
        "Authentication service is unavailable",
      ),
    }
  }
  if (result.status === "unauthenticated") {
    return {
      ok: false,
      response: errorResponse(
        401,
        "unauthorized",
        "Invalid or expired OAuth access token",
        { "www-authenticate": "Bearer" },
      ),
    }
  }
  if (result.user.clientId !== env.oauthClientId) {
    return {
      ok: false,
      response: errorResponse(
        403,
        "client_not_allowed",
        "OAuth token was not issued to the ACW CLI",
      ),
    }
  }

  return { ok: true, user: result.user }
}

type SubscriptionOutcome =
  { ok: true; summary: SubscriptionSummary } | { ok: false; response: Response }

async function getSubscriptionSummary(
  clerk: ClerkGateway,
  userId: string,
): Promise<SubscriptionOutcome> {
  const lookup = await clerk.getSubscription(userId)
  if (lookup.status === "unavailable") {
    return {
      ok: false,
      response: errorResponse(
        503,
        "subscription_unavailable",
        "Subscription service is unavailable",
      ),
    }
  }

  const subscription = lookup.status === "found" ? lookup.subscription : null
  return { ok: true, summary: summarizeSubscription(subscription) }
}

export function createApp({ env, clerk }: AppDependencies) {
  return new Elysia()
    .onError({ as: "global" }, ({ code, error }) => {
      if (code === "NOT_FOUND") {
        return errorResponse(404, "not_found", "Route not found")
      }
      if (code === "VALIDATION") {
        return errorResponse(400, "bad_request", "Request validation failed")
      }
      console.error("acw-api request failed", error)
      return errorResponse(500, "internal_error", "Unexpected server error")
    })
    .get("/healthz", () => jsonResponse({ ok: true }))
    .get("/", () => redirectResponse("https://acw.rest"))
    .get("/v1/subscription", async ({ request }) => {
      const auth = await authenticate(clerk, env, request)
      if (!auth.ok) return auth.response

      const subscription = await getSubscriptionSummary(clerk, auth.user.userId)
      if (!subscription.ok) return subscription.response

      return jsonResponse({
        user_id: auth.user.userId,
        ...subscription.summary,
      })
    })
    .post("/v1/storage/credentials", async ({ request }) => {
      const auth = await authenticate(clerk, env, request)
      if (!auth.ok) return auth.response

      const subscription = await getSubscriptionSummary(clerk, auth.user.userId)
      if (!subscription.ok) return subscription.response
      if (!subscription.summary.active) {
        return Response.json(
          {
            error: "subscription_required",
            message:
              "An active subscription is required to access build objects",
            subscription: subscription.summary,
          },
          { status: 403, headers: COMMON_HEADERS },
        )
      }

      return jsonResponse({
        bucket: env.storage.bucket,
        endpoint: env.storage.endpoint,
        region: "auto",
        access_key_id: env.storage.accessKeyId,
        secret_access_key: env.storage.secretAccessKey,
        session_token: env.storage.sessionToken,
      })
    })
}

export function createConfigurationErrorApp() {
  return new Elysia()
    .onError({ as: "global" }, ({ code }) => {
      if (code === "NOT_FOUND") {
        return errorResponse(404, "not_found", "Route not found")
      }
      return errorResponse(503, "configuration_error", "API is not configured")
    })
    .get("/healthz", () => jsonResponse({ ok: true }))
    .all("/*", () =>
      errorResponse(
        503,
        "configuration_error",
        "API is not configured with the required environment",
      ),
    )
}
