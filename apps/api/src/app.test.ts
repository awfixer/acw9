import { describe, expect, it, vi } from "vitest"
import { Elysia } from "elysia"

import { createApp, createConfigurationErrorApp } from "./application"
import type { ClerkGateway } from "./clerk"
import type { ApiEnv } from "./env"

const env: ApiEnv = {
  clerkSecretKey: "sk_test_secret",
  clerkPublishableKey: "pk_test_publishable",
  oauthClientId: "client_cli",
  storage: {
    bucket: "build-objects",
    endpoint: "https://t3.storage.dev",
    accessKeyId: "access-key",
    secretAccessKey: "secret-key",
    sessionToken: null,
  },
}

const activeSubscription = {
  id: "sub_1",
  status: "active",
  subscriptionItems: [
    {
      status: "active",
      plan: { slug: "free_user", name: "Free" },
      periodEnd: 1_900_000_000_000,
    },
  ],
}

function gateway(overrides: Partial<ClerkGateway> = {}): ClerkGateway {
  return {
    authenticate: () =>
      Promise.resolve({
        status: "authenticated",
        user: {
          userId: "user_1",
          clientId: "client_cli",
          scopes: ["profile", "email"],
        },
      }),
    getSubscription: () =>
      Promise.resolve({
        status: "found",
        subscription: activeSubscription,
      }),
    ...overrides,
  }
}

function request(path: string, init?: RequestInit): Request {
  return new Request(`https://api.acw.rest${path}`, init)
}

const authorized = { authorization: "Bearer access-token" }

async function readJson(response: Response): Promise<unknown> {
  return (await response.json()) as unknown
}

describe("acw api", () => {
  it("serves health without authentication", async () => {
    const response = await createApp({ env, clerk: gateway() }).handle(
      request("/healthz"),
    )
    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(await response.json()).toEqual({ ok: true })
  })

  it("redirects the API root to the main site", async () => {
    const response = await createApp({ env, clerk: gateway() }).handle(
      request("/"),
    )
    expect(response.status).toBe(302)
    expect(response.headers.get("location")).toBe("https://acw.rest")
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(await response.text()).toBe("")
  })

  it("rejects missing or malformed authorization", async () => {
    const app = createApp({ env, clerk: gateway() })
    const cases: ReadonlyArray<Record<string, string>> = [
      {},
      { authorization: "Token access-token" },
      { authorization: "Bearer" },
      { authorization: "Bearer " },
    ]
    const results = await Promise.all(
      cases.map(async (headers) => {
        const response = await app.handle(
          request("/v1/subscription", { headers }),
        )
        return {
          status: response.status,
          wwwAuthenticate: response.headers.get("www-authenticate"),
          body: await readJson(response),
        }
      }),
    )
    for (const result of results) {
      expect(result.status).toBe(401)
      expect(result.wwwAuthenticate).toBe("Bearer")
      expect(result.body).toEqual({
        error: "unauthorized",
        message: "Missing or malformed bearer token",
      })
    }
  })

  it("rejects a token Clerk does not accept", async () => {
    const app = createApp({
      env,
      clerk: gateway({
        authenticate: () => Promise.resolve({ status: "unauthenticated" }),
      }),
    })
    const response = await app.handle(
      request("/v1/subscription", { headers: authorized }),
    )
    expect(response.status).toBe(401)
    expect(response.headers.get("www-authenticate")).toBe("Bearer")
    expect(await response.json()).toEqual({
      error: "unauthorized",
      message: "Invalid or expired OAuth access token",
    })
  })

  it("fails closed when Clerk auth is unavailable", async () => {
    const app = createApp({
      env,
      clerk: gateway({
        authenticate: () => Promise.resolve({ status: "unavailable" }),
      }),
    })
    const response = await app.handle(
      request("/v1/subscription", { headers: authorized }),
    )
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({
      error: "auth_unavailable",
      message: "Authentication service is unavailable",
    })
  })

  it("rejects tokens issued to another OAuth client", async () => {
    const app = createApp({
      env,
      clerk: gateway({
        authenticate: () =>
          Promise.resolve({
            status: "authenticated",
            user: {
              userId: "user_1",
              clientId: "some_other_client",
              scopes: ["profile"],
            },
          }),
      }),
    })
    const response = await app.handle(
      request("/v1/subscription", { headers: authorized }),
    )
    expect(response.status).toBe(403)
    expect(await response.json()).toEqual({
      error: "client_not_allowed",
      message: "OAuth token was not issued to the ACW CLI",
    })
  })

  it("presents the authenticated user's active subscription", async () => {
    let subscriptionUserId: string | null = null
    const app = createApp({
      env,
      clerk: gateway({
        getSubscription: (userId) => {
          subscriptionUserId = userId
          return Promise.resolve({
            status: "found",
            subscription: activeSubscription,
          })
        },
      }),
    })
    const response = await app.handle(
      request("/v1/subscription", { headers: authorized }),
    )
    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(response.headers.get("x-content-type-options")).toBe("nosniff")
    expect(subscriptionUserId).toBe("user_1")
    expect(await response.json()).toEqual({
      user_id: "user_1",
      active: true,
      status: "active",
      plan: "free_user",
      planName: "Free",
      periodEnd: 1_900_000_000_000,
    })
  })

  it("presents no subscription as inactive", async () => {
    const app = createApp({
      env,
      clerk: gateway({
        getSubscription: () => Promise.resolve({ status: "none" }),
      }),
    })
    const response = await app.handle(
      request("/v1/subscription", { headers: authorized }),
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      user_id: "user_1",
      active: false,
      status: "none",
      plan: null,
      planName: null,
      periodEnd: null,
    })
  })

  it("fails closed when subscription lookup is unavailable", async () => {
    const app = createApp({
      env,
      clerk: gateway({
        getSubscription: () => Promise.resolve({ status: "unavailable" }),
      }),
    })
    const routes = [
      { method: "GET", path: "/v1/subscription" },
      { method: "POST", path: "/v1/storage/credentials" },
    ] as const
    const results = await Promise.all(
      routes.map(async ({ method, path }) => {
        const response = await app.handle(
          request(path, { method, headers: authorized }),
        )
        return { status: response.status, body: await readJson(response) }
      }),
    )
    for (const result of results) {
      expect(result.status).toBe(503)
      expect(result.body).toEqual({
        error: "subscription_unavailable",
        message: "Subscription service is unavailable",
      })
    }
  })

  it("requires authentication for storage credentials", async () => {
    const app = createApp({ env, clerk: gateway() })
    const response = await app.handle(
      request("/v1/storage/credentials", { method: "POST" }),
    )
    expect(response.status).toBe(401)
    expect(await response.json()).toEqual({
      error: "unauthorized",
      message: "Missing or malformed bearer token",
    })
  })

  it("denies storage credentials without an active subscription", async () => {
    const app = createApp({
      env,
      clerk: gateway({
        getSubscription: () =>
          Promise.resolve({
            status: "found",
            subscription: {
              id: "sub_2",
              status: "past_due",
              subscriptionItems: [
                {
                  status: "past_due",
                  plan: { slug: "pro", name: "Pro" },
                  periodEnd: 42,
                },
              ],
            },
          }),
      }),
    })
    const response = await app.handle(
      request("/v1/storage/credentials", {
        method: "POST",
        headers: authorized,
      }),
    )
    expect(response.status).toBe(403)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(await response.json()).toEqual({
      error: "subscription_required",
      message: "An active subscription is required to access build objects",
      subscription: {
        active: false,
        status: "past_due",
        plan: "pro",
        planName: "Pro",
        periodEnd: 42,
      },
    })
  })

  it("returns Tigris credentials for an active subscriber", async () => {
    const app = createApp({
      env: {
        ...env,
        storage: { ...env.storage, sessionToken: "session-token" },
      },
      clerk: gateway(),
    })
    const response = await app.handle(
      request("/v1/storage/credentials", {
        method: "POST",
        headers: authorized,
      }),
    )
    expect(response.status).toBe(200)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(response.headers.get("pragma")).toBe("no-cache")
    expect(response.headers.get("referrer-policy")).toBe("no-referrer")
    expect(await response.json()).toEqual({
      bucket: "build-objects",
      endpoint: "https://t3.storage.dev",
      region: "auto",
      access_key_id: "access-key",
      secret_access_key: "secret-key",
      session_token: "session-token",
    })
  })

  it("returns a JSON 404 for unknown routes", async () => {
    const response = await createApp({ env, clerk: gateway() }).handle(
      request("/nope"),
    )
    expect(response.status).toBe(404)
    expect(await response.json()).toEqual({
      error: "not_found",
      message: "Route not found",
    })
  })

  it("keeps error handling when mounted in the server root app", async () => {
    const app = new Elysia().use(createApp({ env, clerk: gateway() }))
    const response = await app.handle(request("/nope"))
    expect(response.status).toBe(404)
    expect(await readJson(response)).toEqual({
      error: "not_found",
      message: "Route not found",
    })

    const health = await app.handle(request("/healthz"))
    expect(health.status).toBe(200)
  })

  it("hides unexpected handler failures", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {})
    const app = createApp({
      env,
      clerk: gateway({
        authenticate: () => Promise.reject(new Error("secret detail")),
      }),
    })
    const response = await app.handle(
      request("/v1/subscription", { headers: authorized }),
    )
    expect(response.status).toBe(500)
    expect(await response.json()).toEqual({
      error: "internal_error",
      message: "Unexpected server error",
    })
    errorSpy.mockRestore()
  })

  it("fails closed with a configuration error app", async () => {
    const app = createConfigurationErrorApp()
    const health = await app.handle(request("/healthz"))
    expect(health.status).toBe(200)

    const response = await app.handle(
      request("/v1/storage/credentials", {
        method: "POST",
        headers: authorized,
      }),
    )
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({
      error: "configuration_error",
      message: "API is not configured with the required environment",
    })
  })
})
