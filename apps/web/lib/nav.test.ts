import { describe, expect, test } from "vitest"

import {
  dashNavItemForPath,
  dashNavItems,
  dashTitleForPath,
  nearestEquivalentAngle,
  nearestNavItem,
  navItemForPath,
  navItems,
  navTitleForPath,
} from "./nav"

describe("nav items", () => {
  test("site and dashboard items carry evenly spaced wheel angles", () => {
    expect(navItems).toHaveLength(9)
    expect(dashNavItems).toHaveLength(9)
    expect(navItems[0]).toMatchObject({
      to: "/",
      title: "Home",
      index: 0,
      angle: 90,
      slot: -90,
    })
    expect(navItems[1]).toMatchObject({
      to: "/doohickeys",
      index: 1,
      angle: 50,
      slot: -50,
    })
    expect(navItems[8]?.angle).toBe(-230)
  })

  test("resolves site items and titles by pathname", () => {
    expect(navItemForPath("/")?.to).toBe("/")
    expect(navItemForPath("/places/abc")?.to).toBe("/places")
    expect(navItemForPath("/dash")?.to).toBeUndefined()
    expect(navTitleForPath("/login")).toBe("Sign in")
    expect(navTitleForPath("/signup")).toBe("Sign up")
    expect(navTitleForPath("/index")).toBe("Index")
    expect(navTitleForPath("/legal/privacy")).toBe("Legal")
    expect(navTitleForPath("/pages/foo/")).toBe("Pages")
    expect(navTitleForPath("/support")).toBe("Support")
    expect(navTitleForPath("/unknown")).toBe("acw")
  })

  test("resolves dashboard items and titles by pathname", () => {
    expect(dashNavItemForPath("/dash/shop")?.to).toBe("/dash/shop")
    expect(dashNavItemForPath("/dash/subscriptions/123")?.to).toBe(
      "/dash/subscriptions",
    )
    expect(dashNavItemForPath("/dash")).toMatchObject({
      to: "/dash",
      title: "Overview",
    })
    expect(dashTitleForPath("/dash")).toBe("Overview")
    expect(dashTitleForPath("/dash/shop")).toBe("Shop")
    expect(dashTitleForPath("/dash/unknown")).toBe("Dashboard")
  })

  test("snaps rotations to the nearest equivalent item", () => {
    expect(nearestEquivalentAngle(90, -45)).toBe(-45)
    expect(nearestEquivalentAngle(350, 10)).toBe(370)
    expect(nearestEquivalentAngle(-10, 350)).toBe(-10)
    expect(nearestNavItem(50, navItems)).toMatchObject({
      item: { to: "/doohickeys" },
      angle: 50,
    })
    expect(nearestNavItem(80, navItems)).toMatchObject({
      item: { to: "/" },
      angle: 90,
    })
    expect(nearestNavItem(130, navItems)).toMatchObject({
      item: { to: "/who" },
      angle: 130,
    })
  })
})
