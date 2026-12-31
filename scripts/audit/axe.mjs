import { AxeBuilder } from "@axe-core/playwright"
import { mkdirSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { chromium } from "playwright-core"

import { findChrome } from "./chrome.mjs"

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)))
const AXE_TAGS = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "wcag22aa",
  "best-practice",
]

async function runAxe(page) {
  const results = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze()
  return results.violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact,
    help: violation.help,
    helpUrl: violation.helpUrl,
    nodes: violation.nodes.map((node) => ({
      target: node.target,
      html: node.html,
      failureSummary: node.failureSummary,
    })),
  }))
}

function customChecks(page) {
  return page.evaluate(() => {
    const issues = []
    const title = document.title.trim()
    if (!title) issues.push("missing document title")
    const description = document
      .querySelector('meta[name="description"]')
      ?.getAttribute("content")
      ?.trim()
    if (!description) issues.push("missing meta description")
    if (document.documentElement.lang !== "en") {
      issues.push(`unexpected html lang "${document.documentElement.lang}"`)
    }
    const viewport = document
      .querySelector('meta[name="viewport"]')
      ?.getAttribute("content")
    if (!viewport || !viewport.includes("width=device-width")) {
      issues.push("missing responsive viewport meta (width=device-width)")
    }
    const visible = (element) => {
      const style = getComputedStyle(element)
      if (style.display === "none" || style.visibility === "hidden")
        return false
      return element.getClientRects().length > 0
    }
    const h1s = [...document.querySelectorAll("h1")].filter((element) =>
      visible(element),
    )
    if (h1s.length !== 1) {
      issues.push(`expected exactly one visible h1, found ${h1s.length}`)
    }
    const mains = [...document.querySelectorAll("main")].filter((element) =>
      visible(element),
    )
    if (mains.length !== 1) {
      issues.push(`expected exactly one main landmark, found ${mains.length}`)
    }
    const images = [...document.querySelectorAll("img")].filter(
      (img) => !img.hasAttribute("alt"),
    )
    if (images.length > 0) {
      issues.push(`${images.length} img element(s) missing alt attribute`)
    }
    const ids = new Map()
    for (const element of document.querySelectorAll("[id]")) {
      const id = element.id
      ids.set(id, (ids.get(id) ?? 0) + 1)
    }
    for (const [id, count] of ids) {
      if (count > 1) issues.push(`duplicate id "${id}" (${count}x)`)
    }
    if (
      document.documentElement.scrollWidth >
      document.documentElement.clientWidth + 1
    ) {
      issues.push(
        `horizontal overflow: ${document.documentElement.scrollWidth}px > ${document.documentElement.clientWidth}px`,
      )
    }
    return issues
  })
}

async function auditPage(page, label, runtimeErrors = []) {
  const violations = await runAxe(page)
  const checks = await customChecks(page)
  for (const error of runtimeErrors) checks.push(`runtime: ${error}`)
  return { label, violations, checks }
}

function watchRuntimeErrors(page) {
  const runtimeErrors = []
  page.on("pageerror", (error) =>
    runtimeErrors.push(`pageerror: ${error.message}`),
  )
  page.on("console", (message) => {
    if (message.type() === "error") {
      runtimeErrors.push(`console: ${message.text()}`)
    }
  })
  return runtimeErrors
}

const REQUIRED_HEADERS = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "content-security-policy": "default-src 'self'",
  "permissions-policy": "camera=()",
  "strict-transport-security": "max-age=",
}

function checkSecurityHeaders(response, path, headerChecks) {
  for (const [name, expected] of Object.entries(REQUIRED_HEADERS)) {
    const value = response.headers()[name]
    if (value === undefined) {
      headerChecks.push(`${path} is missing ${name}`)
      continue
    }
    if (!value.includes(expected)) {
      headerChecks.push(
        `${path} ${name} was "${value}", expected to include "${expected}"`,
      )
    }
  }
}

function logViolationNode(node) {
  console.error(`    ${node.target.join(" ")}`)
  console.error(`      ${node.html.slice(0, 220)}`)
  if (node.failureSummary) {
    console.error(
      `      ${node.failureSummary.replaceAll("\n", "\n      ").slice(0, 400)}`,
    )
  }
}

export async function runAxeAudit({ baseUrl, routes }) {
  const browser = await chromium.launch({
    executablePath: findChrome(),
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
  })

  const results = []
  const add = (entry) => {
    results.push(entry)
    const failed = entry.violations.length > 0 || entry.checks.length > 0
    const marker = failed ? "FAIL" : "PASS"
    console.log(
      `  ${marker} a11y ${entry.label} — ${entry.violations.length} violation(s), ${entry.checks.length} check failure(s)`,
    )
  }
  const addCheck = (label, checks) => {
    const entry = { label, violations: [], checks }
    results.push(entry)
    console.log(
      `  ${checks.length > 0 ? "FAIL" : "PASS"} a11y ${label} — ${checks.length} check failure(s)`,
    )
  }

  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
    reducedMotion: "reduce",
  })
  const page = await context.newPage()
  const runtimeErrors = watchRuntimeErrors(page)

  const settle = async (target = page) => {
    await target
      .waitForLoadState("networkidle", { timeout: 3000 })
      .catch(() => {})
  }

  try {
    for (const route of routes) {
      runtimeErrors.length = 0
      const url = new URL(route, baseUrl).toString()
      const response = await page.goto(url, {
        waitUntil: "load",
        timeout: 30_000,
      })
      await settle()
      const entry = await auditPage(page, route, [...runtimeErrors])
      if (response && response.status() !== 200) {
        entry.checks.push(
          `${route} answered ${response.status()}, expected 200`,
        )
      }
      add(entry)
    }

    // Interactive navigation states: the drawer is not rendered until the
    // menu is opened, so audit both the menu and the info pane.
    runtimeErrors.length = 0
    const navChecks = []
    let navAudited = false
    try {
      await page.goto(new URL("/", baseUrl).toString(), {
        waitUntil: "load",
      })
      await settle()
      runtimeErrors.length = 0
      await page
        .getByRole("button", { name: /^Open menu/u })
        .click({ timeout: 5000 })
      await page
        .locator("#site-nav-dialog[open]")
        .waitFor({ state: "visible", timeout: 5000 })
      await page
        .getByRole("link", { name: "1. Home" })
        .waitFor({ state: "visible", timeout: 5000 })
      await page.waitForTimeout(1200)
      add(await auditPage(page, "nav menu open", [...runtimeErrors]))

      runtimeErrors.length = 0
      await page.getByRole("button", { name: "Info", exact: true }).click()
      await page.waitForTimeout(800)
      add(await auditPage(page, "nav info pane", [...runtimeErrors]))

      await page.getByRole("button", { name: "Close info" }).click()
      await page.waitForTimeout(700)
      await page.getByRole("button", { name: "Close menu" }).click()
      await page.waitForTimeout(1100)
      const dialogOpen = await page
        .locator("#site-nav-dialog")
        .evaluate((element) => element.open)
      if (dialogOpen) {
        navChecks.push("menu did not close from the close button")
      }
      navAudited = true
    } catch (error) {
      navChecks.push(`navigation flow failed: ${error.message}`)
    }
    if (!navAudited || navChecks.length > 0)
      addCheck("navigation flow", navChecks)

    // Theme toggle: audit the light theme too, then restore.
    runtimeErrors.length = 0
    const themeChecks = []
    try {
      await page.goto(new URL("/", baseUrl).toString(), {
        waitUntil: "load",
      })
      await settle()
      runtimeErrors.length = 0
      await page
        .getByRole("button", { name: "Toggle dark mode" })
        .first()
        .click({ timeout: 5000 })
      await page.waitForTimeout(800)
      add(await auditPage(page, "light theme", [...runtimeErrors]))
      await page
        .getByRole("button", { name: "Toggle dark mode" })
        .first()
        .click({ timeout: 5000 })
      await page.waitForTimeout(800)
    } catch (error) {
      themeChecks.push(`theme toggle failed: ${error.message}`)
      addCheck("theme toggle", themeChecks)
    }

    // Unknown page: the root not-found boundary with a real 404 status.
    runtimeErrors.length = 0
    const notFoundResponse = await page.goto(
      new URL("/nope", baseUrl).toString(),
      { waitUntil: "load" },
    )
    await settle()
    const notFoundErrors = runtimeErrors.filter(
      (error) =>
        !error.startsWith(
          "console: Failed to load resource: the server responded with a status of 404",
        ),
    )
    const notFound = await auditPage(page, "/nope (404)", notFoundErrors)
    if (notFoundResponse?.status() !== 404) {
      notFound.checks.push(`404 route answered ${notFoundResponse?.status()}`)
    }
    add(notFound)

    // ---------------------------------------------------------------- mobile --
    // A phone viewport with motion enabled: catches horizontal overflow, touch
    // target sizes (WCAG 2.2), and contrast/focus rules at a real mobile width.
    const mobileContext = await browser.newContext({
      viewport: { width: 375, height: 667 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      reducedMotion: "no-preference",
    })
    const mobilePage = await mobileContext.newPage()
    const mobileErrors = watchRuntimeErrors(mobilePage)
    try {
      for (const route of routes) {
        mobileErrors.length = 0
        const response = await mobilePage.goto(
          new URL(route, baseUrl).toString(),
          { waitUntil: "load", timeout: 30_000 },
        )
        await settle(mobilePage)
        const entry = await auditPage(mobilePage, `${route} (mobile)`, [
          ...mobileErrors,
        ])
        if (response && response.status() !== 200) {
          entry.checks.push(
            `${route} answered ${response.status()} on mobile, expected 200`,
          )
        }
        add(entry)
      }
    } finally {
      await mobileContext.close()
    }

    // --------------------------------------------------------------- keyboard --
    // Tab through each route with the keyboard only: focus must move to visible
    // interactive elements, and every focused element needs a visible focus
    // indicator (outline or box-shadow).
    const keyboardChecks = []
    for (const route of routes) {
      await page.goto(new URL(route, baseUrl).toString(), {
        waitUntil: "load",
      })
      await settle()
      const info = await page.evaluate(() => {
        const selector =
          'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])'
        const visible = (el) => {
          const style = getComputedStyle(el)
          return (
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            el.getClientRects().length > 0
          )
        }
        return [...document.querySelectorAll(selector)].filter((element) =>
          visible(element),
        ).length
      })
      const steps = Math.min(info + 2, 30)
      let previous = null
      for (let i = 0; i < steps; i++) {
        await page.keyboard.press("Tab")
        const state = await page.evaluate(() => {
          const el = document.activeElement
          if (!el || el === document.body) return null
          const style = getComputedStyle(el)
          const outlineVisible =
            style.outlineStyle !== "none" &&
            style.outlineWidth !== "0px" &&
            style.outlineColor !== "rgba(0, 0, 0, 0)" &&
            style.outlineColor !== "transparent"
          const shadowVisible =
            style.boxShadow !== "none" && style.boxShadow.trim() !== ""
          const name = `${el.tagName.toLowerCase()}${el.id ? "#" + el.id : ""}${el.getAttribute("aria-label") ? `[aria-label="${el.getAttribute("aria-label")}"]` : ""}${el.textContent?.trim() ? ` "${el.textContent.trim().slice(0, 30)}"` : ""}`
          return {
            name,
            focusVisible: el.matches(":focus-visible"),
            outlineVisible,
            shadowVisible,
          }
        })
        if (!state) continue
        if (state.name === previous) continue
        previous = state.name
        if (!state.focusVisible) {
          keyboardChecks.push(
            `${route}: focused ${state.name} did not match :focus-visible`,
          )
        }
        if (!state.outlineVisible && !state.shadowVisible) {
          keyboardChecks.push(
            `${route}: focused ${state.name} has no visible focus indicator`,
          )
        }
      }
    }
    addCheck("keyboard focus", keyboardChecks)

    // ----------------------------------------------------------------- no-JS --
    // The server-rendered shell must carry real content before hydration and
    // without JavaScript at all.
    const noJsChecks = []
    const noJsContext = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 1280, height: 900 },
    })
    const noJsPage = await noJsContext.newPage()
    try {
      for (const route of routes) {
        const response = await noJsPage.goto(
          new URL(route, baseUrl).toString(),
          { waitUntil: "load", timeout: 30_000 },
        )
        if (response && response.status() !== 200) {
          noJsChecks.push(`${route} answered ${response?.status()} without JS`)
        }
        const structure = await noJsPage.evaluate(() => {
          const visible = (el) => {
            const style = getComputedStyle(el)
            return (
              style.display !== "none" &&
              style.visibility !== "hidden" &&
              el.getClientRects().length > 0
            )
          }
          const h1 = [...document.querySelectorAll("h1")].find((element) =>
            visible(element),
          )
          const main = [...document.querySelectorAll("main")].find((element) =>
            visible(element),
          )
          return {
            h1Text: h1?.textContent?.trim() ?? "",
            hasMain: Boolean(main),
            bodyText: document.body.textContent?.trim().length ?? 0,
          }
        })
        if (!structure.h1Text)
          noJsChecks.push(`${route} has no visible h1 without JS`)
        if (!structure.hasMain)
          noJsChecks.push(`${route} has no visible main without JS`)
        if (structure.bodyText < 10)
          noJsChecks.push(`${route} renders almost no content without JS`)
      }
    } finally {
      await noJsContext.close()
    }
    addCheck("no-JS rendering", noJsChecks)

    // ------------------------------------------------------- internal links -----
    // Every same-origin link rendered on the audited routes must resolve (no
    // 404/500) and /robots.txt must be served.
    const linkChecks = []
    const seenLinks = new Set()
    for (const route of routes) {
      await page.goto(new URL(route, baseUrl).toString(), {
        waitUntil: "load",
      })
      await settle()
      const hrefs = await page.evaluate(() =>
        [...document.querySelectorAll("a[href]")].map(
          (a) => a.getAttribute("href") ?? "",
        ),
      )
      for (const href of hrefs) {
        if (
          !href ||
          href.startsWith("#") ||
          /(mailto:|tel:|javascript:)/u.test(href)
        )
          continue
        let url
        try {
          url = new URL(href, baseUrl)
        } catch {
          linkChecks.push(`${route}: unparseable link "${href}"`)
          continue
        }
        if (url.origin !== new URL(baseUrl).origin) continue
        seenLinks.add(`${url.pathname}${url.search}`)
      }
    }
    for (const link of seenLinks) {
      try {
        const response = await context.request.get(
          new URL(link, baseUrl).toString(),
          { failOnStatusCode: false },
        )
        if (response.status() >= 400) {
          linkChecks.push(`internal link ${link} answered ${response.status()}`)
        }
      } catch (error) {
        linkChecks.push(`internal link ${link} failed: ${error.message}`)
      }
    }
    try {
      const robots = await context.request.get(
        new URL("/robots.txt", baseUrl).toString(),
      )
      if (robots.status() === 200) {
        const text = await robots.text()
        if (!/user-agent/iu.test(text)) {
          linkChecks.push("/robots.txt has no User-agent directive")
        }
      } else {
        linkChecks.push(`/robots.txt answered ${robots.status()}, expected 200`)
      }
    } catch (error) {
      linkChecks.push(`/robots.txt failed: ${error.message}`)
    }
    addCheck("internal links + robots.txt", linkChecks)

    // ------------------------------------------------------- security headers ---
    const headerChecks = []
    for (const path of ["/", "/api/botid"]) {
      try {
        const response = await context.request.get(
          new URL(path, baseUrl).toString(),
          { failOnStatusCode: false },
        )
        checkSecurityHeaders(response, path, headerChecks)
      } catch (error) {
        headerChecks.push(`${path} header check failed: ${error.message}`)
      }
    }
    addCheck("security headers", headerChecks)
  } finally {
    await context.close()
    await browser.close()
  }

  const failures = results.filter(
    (entry) => entry.violations.length > 0 || entry.checks.length > 0,
  )
  mkdirSync(resolve(ROOT, "audit-results"), { recursive: true })
  writeFileSync(
    resolve(ROOT, "audit-results/a11y.json"),
    JSON.stringify({ baseUrl, results }, null, 2),
  )

  if (failures.length > 0) {
    console.error("\nAccessibility failures:")
    for (const failure of failures) {
      console.error(`\n[${failure.label}]`)
      for (const check of failure.checks) console.error(`  check: ${check}`)
      for (const violation of failure.violations) {
        console.error(
          `  ${violation.id} (${violation.impact}): ${violation.help} — ${violation.helpUrl}`,
        )
        for (const node of violation.nodes.slice(0, 5)) {
          logViolationNode(node)
        }
      }
    }
    return { passed: false, results }
  }

  console.log(`\nAxe: ${results.length} page/state audits passed.`)
  return { passed: true, results }
}
