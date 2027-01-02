# Testing guide

`AGENTS.md` carries the short verification contract; this file is the manual.
Every layer below is executable and must stay green.

| Layer                | Catches                                                                                                | Command                                       | Speed          |
| -------------------- | ------------------------------------------------------------------------------------------------------ | --------------------------------------------- | -------------- |
| Type check           | wrong shapes, missing exports, broken types                                                            | `bun run check`                               | seconds        |
| Lint                 | strict correctness/suspicious/perf/pedantic, Next.js, jsx-a11y, React perf, type-aware rules           | `bun run lint`                                | seconds        |
| Unit/component tests | pure logic, DOM behaviour, component axe violations                                                    | `bun run test`                                | seconds        |
| Format               | formatting drift                                                                                       | `bun run fmt` / `bun run fmt:check`           | seconds        |
| Test quality         | weak/tautological tests, surviving mutants                                                             | `bun run mutation:check` / `bun run mutation` | fast / minutes |
| Build                | production compilation and route prerender                                                             | `bun run build`                               | ~20s           |
| Browser a11y audit   | axe on every route + interactive states, mobile, keyboard focus, no-JS, links/robots, security headers | `bun run audit:a11y`                          | ~30s           |
| Lighthouse audit     | mobile/desktop scores + Core Web Vitals budgets                                                        | `bun run audit:lighthouse`                    | ~1 min         |
| Full audit           | build + the two audits above                                                                           | `bun run audit`                               | ~1-2 min       |
| Bundle budget        | client JS/CSS/other byte ceilings + secret leak scan                                                   | `bun run budget` (after build)                | <1s            |

CI (`.github/workflows/ci.yml`) runs the tests, check, lint, format check and
build in the `check` job, and the browser audit plus budget in the `audit` job.

## Unit and component tests (Vitest)

Vitest is the JavaScript/TypeScript test runner; `vitest.config.mts` owns the
configuration and aliases `@` to `apps/web` and `@workspace/ui` to
`packages/ui/src`. Tests use explicit imports from `vitest`.

- Tests live beside the code: `apps/web/lib/*.test.ts`,
  `apps/web/components/*.test.tsx`, `apps/api/src/*.test.ts`,
  `scripts/**/*.test.ts`. API tests call the real Elysia handler through
  `app.handle()` with a fake Clerk gateway; never hit Clerk or Tigris from a
  unit test.
- DOM tests opt into jsdom with `// @vitest-environment jsdom` on line 1. Call
  `cleanup()` in `afterEach` and reset any shared DOM state.
- Component tests use `@testing-library/react` with role/label queries and
  assert on the DOM directly. Run `expectNoAxeViolations(container)` from
  `apps/web/test/a11y.ts` for cheap component-level checks (layout and contrast
  rules are disabled in jsdom and enforced by the browser audit).
- Work test-first: reproduce every bug with a failing test first, add the test
  for a new behaviour in the same change, and keep tests unchanged under
  refactors. Assert behaviour, not implementation details.
- `bun run test` runs once; `bun run test:watch` watches.

## Parrot (mutation testing with Vitest)

Parrot audits the Git diff and mutation-tests changed code using the Vitest
suite. It is installed as `parrot`; `.parrot.toml` enables the incremental
cache and test selection.

- `bun run mutation:check` (`parrot check --static-only`) runs the fast static
  rules (PAR001-PAR011) before a commit.
- `bun run mutation` runs the full static + mutation pass; run it before
  claiming tests protect behaviour. Survivors mean a test is missing or too
  weak; add a focused test rather than accepting the survivor.

## Browser audit (axe + Lighthouse)

`bun run audit` builds and runs `scripts/audit.mjs`, which starts the built
Next.js production server under Bun behind a local brotli/gzip proxy (like
Vercel's edge) unless `AUDIT_URL` points at an already-running server.

- **Routes**: `scripts/audit/routes.mjs` declares every public page route (`/`,
  `/build`, `/build/plans`, `/build/models`, `/build/enterprise`, `/build/docs`,
  `/umcp`, `/support`, `/legal`, `/legal/privacy`). Add new routes there.
- **Accessibility (`scripts/audit/axe.mjs`)**: uses `@axe-core/playwright` with
  `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`, and `best-practice`
  tags. It also runs custom checks (title, meta description, `lang`, responsive
  viewport, one visible `h1`/`main`, image `alt`, duplicate ids, console/page
  errors, horizontal overflow), a 375×667 mobile pass, keyboard focus pass,
  no-JS render check, internal link + `/robots.txt` crawl, security header
  checks, and interactive states (nav menu open, nav info pane, light theme,
  `/nope` 404). Writes `audit-results/a11y.json`.
- **Lighthouse (`scripts/audit/lighthouse.mjs`)**: mobile performance ≥ 0.75,
  desktop performance ≥ 0.95, accessibility/best-practices/SEO = 1; mobile LCP
  ≤ 2.5s, TBT ≤ 1.5s, CLS ≤ 0.01; desktop LCP ≤ 1.5s, TBT ≤ 300ms, CLS ≤ 0.01.
  Writes `audit-results/lighthouse.json`.
- **Tunables**: `AUDIT_URL`, `AUDIT_PORT`, `AUDIT_ROUTES`, `AUDIT_DESKTOP`,
  `AUDIT_PERF_MIN`, `AUDIT_DESKTOP_PERF_MIN`, `AUDIT_LCP_MS`,
  `AUDIT_TBT_MS`, `AUDIT_CLS`, and the desktop variants, plus `CHROME_PATH`.
  `scripts/audit/chrome.mjs` also finds the Nix Playwright Chromium via
  `PLAYWRIGHT_BROWSERS_PATH`.
- `bun run audit:a11y` and `bun run audit:lighthouse` run one half.

## Bundle budget

`bun run budget` (after `bun run build`) reads `apps/web/.next/static` and fails
if raw client JS, largest JS file, CSS, or other assets exceed the ceilings in
`scripts/budget.mjs`, or if a secret-looking env value leaked into the bundle.
Writes `audit-results/budget.json`. Raise a ceiling only with measured evidence.

## Playwright MCP

`opencode.json` and `.mcp.json` configure the local Playwright MCP server:

```json
"playwright": {
  "type": "local",
  "command": ["playwright-mcp", "--headless", "--isolated"],
  "enabled": true
}
```

Use the `playwright` MCP tools for real-browser interaction while developing.
The formal browser gate is still `bun run audit`; extend `scripts/audit/axe.mjs`
when adding a route or interactive state. Never run `npx playwright`; the
environment blocks the Node toolchain — use Bun (`bun`, `bunx --bun` only for
uninstalled tools, `process.execPath` for spawns).

## Strict tooling

- `bunfig.toml` sets formatter `trailingComma = "all"` and `bun run fmt:check`
  gates formatting in CI.
- `bun lint` runs with `typeAware = true`, `typeCheck = true`,
  `maxWarnings = 0`, and the `correctness`, `suspicious`, `perf`, and `pedantic`
  categories at `error`; all Next.js rules are errors. `jsx-a11y` and
  `react-perf` rules are active. The only off/tuned rules are documented in
  `bunfig.toml` (framework-mutable parameter types, line-count ceilings, test
  mock scoping, and sequential browser-audit loops).
- Never disable or weaken a rule, test, audit check, or budget to get green;
  fix the root cause.

## Research notes (hosted Firecrawl)

Firecrawl search (`accessibility` + `performance` testing frameworks) surfaced
the same consensus stack that this repo enforces, plus alternatives considered:

- Adopted: **axe-core** via **@axe-core/playwright** for real-browser WCAG
  checks; **Lighthouse** for lab performance/Core Web Vitals; **Vitest +
  jsdom + @testing-library/react + axe-core** for component checks; **Parrot**
  mutation testing; bundle budget; static **jsx-a11y** / **react-perf** lint
  rules; **Vercel Speed Insights** (gated to Vercel deployments) for field data.
- Considered, not added now: **Lighthouse CI** (`@lhci/cli` — this repo's
  Lighthouse script already enforces the same budgets locally/CI),
  **Pa11y/pa11y-ci** (second engine; possible follow-up crawl), **size-limit**
  (redundant with the raw-byte budget script), **vitest-axe** (unmaintained
  since 2022; call axe-core directly as `apps/web/test/a11y.ts` does),
  **WAVE / Accessibility Insights** (manual passes still required — automated
  tools catch only part of WCAG).
