export type SubscriptionPlanRecord = {
  slug: string
  name: string
}

export type SubscriptionItemRecord = {
  status: string
  plan: SubscriptionPlanRecord | null
  periodEnd: number | null
}

export type SubscriptionRecord = {
  id: string
  status: string
  subscriptionItems: readonly SubscriptionItemRecord[]
}

export type SubscriptionSummary = {
  active: boolean
  status: string
  plan: string | null
  planName: string | null
  periodEnd: number | null
}

export function summarizeSubscription(
  subscription: SubscriptionRecord | null,
): SubscriptionSummary {
  if (subscription === null) {
    return {
      active: false,
      status: "none",
      plan: null,
      planName: null,
      periodEnd: null,
    }
  }

  const activeItem =
    subscription.subscriptionItems.find((item) => item.status === "active") ??
    null
  const displayItem = activeItem ?? subscription.subscriptionItems[0] ?? null

  return {
    active: subscription.status === "active" && activeItem !== null,
    status: subscription.status,
    plan: displayItem?.plan?.slug ?? null,
    planName: displayItem?.plan?.name ?? null,
    periodEnd: displayItem?.periodEnd ?? null,
  }
}
