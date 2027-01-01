export const BUILD_GITHUB_URL = "https://github.com/awfixer/build"

export const BUILD_NAV_ITEMS = [
  { href: "/build/docs", label: "Docs" },
  { href: "/build/models", label: "Models" },
  { href: "/build/plans", label: "Subscriptions" },
  { href: "/build/enterprise", label: "Enterprise" },
] as const

export const BUILD_PLANS = [
  { name: "Base", price: 25 },
  { name: "Pro", price: 100 },
  { name: "Ultra", price: 250 },
  { name: "Max", price: 500 },
] as const
