import { describe, expect, it } from "vitest"

import { summarizeSubscription } from "./subscription"

describe("summarizeSubscription", () => {
  it("reports no subscription as inactive", () => {
    const summary = summarizeSubscription(null)
    expect(summary.active).toBe(false)
    expect(summary.status).toBe("none")
    expect(summary.plan).toBeNull()
    expect(summary.planName).toBeNull()
    expect(summary.periodEnd).toBeNull()
  })

  it("reports an active subscription with an active item as active", () => {
    expect(
      summarizeSubscription({
        id: "sub_1",
        status: "active",
        subscriptionItems: [
          {
            status: "active",
            plan: { slug: "free_user", name: "Free" },
            periodEnd: 1_900_000_000_000,
          },
        ],
      }),
    ).toEqual({
      active: true,
      status: "active",
      plan: "free_user",
      planName: "Free",
      periodEnd: 1_900_000_000_000,
    })
  })

  it("fails closed when the subscription is active but every item is not", () => {
    expect(
      summarizeSubscription({
        id: "sub_2",
        status: "active",
        subscriptionItems: [
          {
            status: "past_due",
            plan: { slug: "pro", name: "Pro" },
            periodEnd: 42,
          },
        ],
      }),
    ).toEqual({
      active: false,
      status: "active",
      plan: "pro",
      planName: "Pro",
      periodEnd: 42,
    })
  })

  it("fails closed when the subscription itself is past due", () => {
    expect(
      summarizeSubscription({
        id: "sub_3",
        status: "past_due",
        subscriptionItems: [
          {
            status: "active",
            plan: { slug: "pro", name: "Pro" },
            periodEnd: 99,
          },
        ],
      }),
    ).toEqual({
      active: false,
      status: "past_due",
      plan: "pro",
      planName: "Pro",
      periodEnd: 99,
    })
  })

  it("fails closed without items", () => {
    const summary = summarizeSubscription({
      id: "sub_4",
      status: "active",
      subscriptionItems: [],
    })
    expect(summary.active).toBe(false)
    expect(summary.status).toBe("active")
    expect(summary.plan).toBeNull()
    expect(summary.planName).toBeNull()
    expect(summary.periodEnd).toBeNull()
  })

  it("prefers the first active item over earlier inactive items", () => {
    expect(
      summarizeSubscription({
        id: "sub_5",
        status: "active",
        subscriptionItems: [
          {
            status: "ended",
            plan: { slug: "old", name: "Old" },
            periodEnd: 1,
          },
          {
            status: "active",
            plan: { slug: "pro", name: "Pro" },
            periodEnd: 2,
          },
        ],
      }),
    ).toEqual({
      active: true,
      status: "active",
      plan: "pro",
      planName: "Pro",
      periodEnd: 2,
    })
  })

  it("handles an item without a plan", () => {
    const summary = summarizeSubscription({
      id: "sub_6",
      status: "active",
      subscriptionItems: [{ status: "active", plan: null, periodEnd: null }],
    })
    expect(summary.active).toBe(true)
    expect(summary.status).toBe("active")
    expect(summary.plan).toBeNull()
    expect(summary.planName).toBeNull()
    expect(summary.periodEnd).toBeNull()
  })
})
