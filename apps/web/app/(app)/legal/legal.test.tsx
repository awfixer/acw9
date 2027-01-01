// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react"
import type { AnchorHTMLAttributes, ReactNode } from "react"
import { afterEach, describe, expect, test, vi } from "vitest"

import {
  GRAFANA_SUBPROCESSORS,
  GRAFANA_SUBPROCESSORS_URL,
  LEGAL_LAST_UPDATED,
  PRIVACY_EMAIL,
  SERVICE_PROVIDER_KIND_LABELS,
  SERVICE_PROVIDERS,
  WEBSITE_STACK,
} from "@/lib/legal"
import { expectNoAxeViolations } from "@/test/a11y"

import LegalPage, { metadata as legalMetadata } from "./page"
import PrivacyPage, { metadata as privacyMetadata } from "./privacy/page"

vi.mock("next/link", () => ({
  default: function MockLink({
    href,
    children,
    prefetch,
    ...rest
  }: {
    href: string
    children?: ReactNode
    prefetch?: unknown
  } & AnchorHTMLAttributes<HTMLAnchorElement>) {
    return (
      <a
        href={href}
        data-prefetch={prefetch === true ? "true" : undefined}
        {...rest}
      >
        {children}
      </a>
    )
  },
}))

afterEach(() => {
  cleanup()
})

describe("LegalPage", () => {
  test("links to the privacy policy and offers a privacy contact", async () => {
    const { container } = render(<LegalPage />)

    expect(
      screen.getByRole("heading", { level: 1, name: "Legal" }),
    ).toBeTruthy()
    const policyLink = screen.getByRole("link", { name: /privacy policy/iu })
    expect(policyLink.getAttribute("href")).toBe("/legal/privacy")
    expect(Object.hasOwn(policyLink.dataset, "prefetch")).toBe(false)
    expect(policyLink.textContent).toContain(LEGAL_LAST_UPDATED)

    const emailLink = screen.getByRole("link", { name: PRIVACY_EMAIL })
    expect(emailLink.getAttribute("href")).toBe(`mailto:${PRIVACY_EMAIL}`)
    expect(legalMetadata.title).toBe("Legal — acw")
    expect(legalMetadata.description).toMatch(/privacy policy/iu)
    await expectNoAxeViolations(container)
  })
})

describe("PrivacyPage", () => {
  test("discloses every website service provider and data category", async () => {
    const { container } = render(<PrivacyPage />)

    expect(
      screen.getByRole("heading", { level: 1, name: "Privacy Policy" }),
    ).toBeTruthy()
    expect(
      screen
        .getByText(LEGAL_LAST_UPDATED)
        .closest("time")
        ?.getAttribute("datetime"),
    ).toBe("2026-12-31")

    for (const provider of SERVICE_PROVIDERS) {
      const card = screen.getByRole("article", { name: provider.name })
      const badge = within(card).getByText(
        SERVICE_PROVIDER_KIND_LABELS[provider.kind],
      )
      expect(badge).toBeTruthy()
      expect(badge.className.includes("badgeSubprocessor")).toBe(
        provider.kind === "subprocessor",
      )
      expect(within(card).getByText(provider.role)).toBeTruthy()
      expect(within(card).getByText(provider.data)).toBeTruthy()
      expect(within(card).getByText(provider.location)).toBeTruthy()
    }

    for (const item of WEBSITE_STACK) {
      expect(screen.getByText(item)).toBeTruthy()
    }

    await expectNoAxeViolations(container)
  })

  test("names Cloudflare, Vercel, AWS America, and Fly.io as subprocessors", () => {
    render(<PrivacyPage />)

    const subprocessors = SERVICE_PROVIDERS.filter(
      (provider) => provider.kind === "subprocessor",
    )
    expect(subprocessors.map((provider) => provider.name)).toEqual([
      "Cloudflare, Inc.",
      "Vercel Inc.",
      "Amazon Web Services, Inc. (AWS America)",
      "Fly.io, Inc.",
    ])

    for (const provider of subprocessors) {
      const card = screen.getByRole("article", { name: provider.name })
      expect(within(card).getByText("Subprocessor")).toBeTruthy()
    }
  })

  test("lists all eight Grafana Labs subprocessors and links to their source", () => {
    render(<PrivacyPage />)

    const region = screen.getByRole("region", {
      name: /grafana labs and its subprocessors/iu,
    })
    const items = within(region).getAllByRole("listitem")
    expect(items).toHaveLength(8)
    expect(GRAFANA_SUBPROCESSORS).toHaveLength(8)

    for (const subprocessor of GRAFANA_SUBPROCESSORS) {
      const nameNode = within(region).getByText(subprocessor.name)
      const item = nameNode.closest("li")
      expect(item?.textContent).toContain(subprocessor.country)
      expect(item?.textContent).toContain(subprocessor.purpose)
    }

    const sourceLinks = within(region).getAllByRole("link", {
      name: /list of subprocessors/iu,
    })
    expect(sourceLinks.length).toBeGreaterThanOrEqual(2)
    for (const link of sourceLinks) {
      expect(link.getAttribute("href")).toBe(GRAFANA_SUBPROCESSORS_URL)
    }
  })

  test("provides the privacy contact, metadata, and no axe violations", async () => {
    const { container } = render(<PrivacyPage />)

    const emailLinks = screen.getAllByRole("link", { name: PRIVACY_EMAIL })
    expect(emailLinks.length).toBeGreaterThanOrEqual(3)
    for (const link of emailLinks) {
      expect(link.getAttribute("href")).toBe(`mailto:${PRIVACY_EMAIL}`)
    }

    const legalLinks = screen
      .getAllByRole("link", { name: /legal/iu })
      .filter((link) => link.getAttribute("href") === "/legal")
    expect(legalLinks).toHaveLength(2)
    for (const link of legalLinks) {
      expect(Object.hasOwn(link.dataset, "prefetch")).toBe(false)
    }
    expect(privacyMetadata.title).toBe("Privacy Policy — acw")
    expect(privacyMetadata.description).toMatch(/subprocessors/iu)
    await expectNoAxeViolations(container)
  })

  test("numbers every policy section and renders a matching table of contents", () => {
    const { container } = render(<PrivacyPage />)

    const sections = [...container.querySelectorAll("section[id]")]
    const sectionIds = sections.map((section) => section.id)
    expect(sectionIds).toHaveLength(12)

    for (const [index, section] of sections.entries()) {
      const number = String(index + 1).padStart(2, "0")
      expect(
        section.querySelector('[aria-hidden="true"]')?.textContent?.trim(),
      ).toBe(number)
      const tocLinks = [
        ...container.querySelectorAll(`a[href="#${section.id}"]`),
      ]
      expect(tocLinks).toHaveLength(2)
      for (const link of tocLinks) {
        const text = link.textContent.replaceAll(/\s+/gu, " ").trim()
        expect(text.startsWith(number)).toBe(true)
        expect(text.length).toBeGreaterThan(number.length)
      }
    }

    const tocTargets = [
      ...new Set(
        [...container.querySelectorAll('a[href^="#"]')].map((link) =>
          link.getAttribute("href")?.slice(1),
        ),
      ),
    ]
    expect(tocTargets).toEqual(sectionIds)
  })
})
