import { describe, expect, it } from "vitest"

import {
  createClerkGatewayFromSdk,
  type AuthRequestState,
  type ClerkSdk,
} from "./clerk"
import type { SubscriptionRecord } from "./subscription"

const request = new Request("https://api.acw.rest/v1/subscription")

function authenticatedState(): AuthRequestState {
  return {
    isAuthenticated: true,
    toAuth: () => ({
      userId: "user_1",
      clientId: "client_cli",
      scopes: ["profile", "email"],
    }),
  }
}

function rejectWith(error: Error): Promise<SubscriptionRecord> {
  return Promise.reject(error)
}

function sdk(overrides: Partial<ClerkSdk> = {}): ClerkSdk {
  return {
    authenticateRequest: () => Promise.resolve(authenticatedState()),
    getUserSubscription: () =>
      Promise.resolve({
        id: "sub_1",
        status: "active",
        subscriptionItems: [
          {
            status: "active",
            plan: { slug: "free_user", name: "Free" },
            periodEnd: 123,
          },
        ],
      }),
    ...overrides,
  }
}

describe("createClerkGatewayFromSdk", () => {
  it("maps an authenticated OAuth request", async () => {
    const gateway = createClerkGatewayFromSdk(sdk())
    await expect(gateway.authenticate(request)).resolves.toEqual({
      status: "authenticated",
      user: {
        userId: "user_1",
        clientId: "client_cli",
        scopes: ["profile", "email"],
      },
    })
  })

  it("rejects an unauthenticated request", async () => {
    const gateway = createClerkGatewayFromSdk(
      sdk({
        authenticateRequest: () =>
          Promise.resolve({
            isAuthenticated: false,
            reason: "token-expired",
          }),
      }),
    )
    const result = await gateway.authenticate(request)
    expect(result.status).toBe("unauthenticated")
  })

  it.each([
    {
      reason: "secret-key-invalid",
    },
    {
      reason: "jwk-remote-failed-to-load",
    },
    {
      reason: "unexpected-error",
    },
    {
      message: "Error loading Clerk JWKS from https://clerk.acw.rest",
    },
  ])("reports upstream auth failures as unavailable", async (state) => {
    const gateway = createClerkGatewayFromSdk(
      sdk({
        authenticateRequest: () =>
          Promise.resolve({ isAuthenticated: false, ...state }),
      }),
    )
    const result = await gateway.authenticate(request)
    expect(result.status).toBe("unavailable")
  })

  it("reports a thrown auth failure as unavailable", async () => {
    const gateway = createClerkGatewayFromSdk(
      sdk({
        authenticateRequest: () => Promise.reject(new Error("network down")),
      }),
    )
    const result = await gateway.authenticate(request)
    expect(result.status).toBe("unavailable")
  })

  it("maps a found subscription", async () => {
    const gateway = createClerkGatewayFromSdk(sdk())
    await expect(gateway.getSubscription("user_1")).resolves.toEqual({
      status: "found",
      subscription: {
        id: "sub_1",
        status: "active",
        subscriptionItems: [
          {
            status: "active",
            plan: { slug: "free_user", name: "Free" },
            periodEnd: 123,
          },
        ],
      },
    })
  })

  it("maps a subscription item without a plan", async () => {
    const subscription: SubscriptionRecord = {
      id: "sub_2",
      status: "active",
      subscriptionItems: [{ status: "active", plan: null, periodEnd: null }],
    }
    const gateway = createClerkGatewayFromSdk(
      sdk({ getUserSubscription: () => Promise.resolve(subscription) }),
    )
    await expect(gateway.getSubscription("user_1")).resolves.toEqual({
      status: "found",
      subscription,
    })
  })

  it("treats Clerk 404 and billing_not_enabled responses as no subscription", async () => {
    const errors = [
      Object.assign(new Error("not found"), { status: 404 }),
      Object.assign(new Error("billing not enabled"), {
        status: 403,
        errors: [{ code: "billing_not_enabled" }],
      }),
      Object.assign(new Error("billing not enabled"), {
        status: 403,
        code: "billing_not_enabled",
      }),
    ]
    const results = await Promise.all(
      errors.map((error) => {
        const gateway = createClerkGatewayFromSdk(
          sdk({ getUserSubscription: () => rejectWith(error) }),
        )
        return gateway.getSubscription("user_1")
      }),
    )
    for (const result of results) {
      expect(result.status).toBe("none")
    }
  })

  it.each([
    {
      name: "billing disabled",
      error: Object.assign(new Error("billing disabled"), { status: 400 }),
    },
    {
      name: "other 403",
      error: Object.assign(new Error("forbidden"), {
        status: 403,
        errors: [{ code: "forbidden" }],
      }),
    },
    { name: "network down", error: new Error("network down") },
  ])("reports $name as unavailable", async ({ error }) => {
    const gateway = createClerkGatewayFromSdk(
      sdk({ getUserSubscription: () => Promise.reject(error) }),
    )
    const result = await gateway.getSubscription("user_1")
    expect(result.status).toBe("unavailable")
  })
})
