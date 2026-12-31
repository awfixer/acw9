> **Update this file:** whenever conventions, commands, guardrails, or dependencies change, update this file in the same change. A stale file is worse than no file.

# Next.js

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `apps/web/node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.

`agentRules` and `experimental.agentUpgrade` are disabled in `apps/web/next.config.ts` so `next dev` does not recreate a second `AGENTS.md` under `apps/web/`. This root file is the single source of agent instructions.

## Next.js upgrade reminders

Upgrade reminders are disabled in `apps/web/next.config.ts` (`experimental.agentUpgrade: false`) so `next dev` does not recreate `apps/web/AGENTS.md`. If they are re-enabled, follow any emitted reminders while respecting user instructions declining upgrades.

# Project directives

- This website is built on Vercel. We are on the free plan right now and will upgrade to Pro. What Vercel provides we shall use — prefer Vercel's platform features and services over building our own equivalents.
- Do not write code for something the browser already provides.
- Any shadcn/ui components we install must be reviewed and, where possible, aligned with our browser-API-first approach. Every UI/SDK component we build must be reviewed for the same problem: prefer what the browser already provides over reimplementing it.
- BotID is configured for `POST /api/*` in `apps/web/instrumentation-client.ts` and verified with `checkBotId()` in `apps/web/app/api/botid/route.ts`. Any server handler that calls `checkBotId()` must be listed in the client `protect` array. Vercel routes BotID challenge and detection requests automatically, so do not add `withBotId` to `apps/web/next.config.ts`.
- Fingerprint device identification uses `@fingerprint/react`, initialized once by `FingerprintClientProvider` in `apps/web/app/(app)/layout.tsx` (region `us`, custom endpoint `https://9.acw.rest`, overridable via `NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY` and `NEXT_PUBLIC_FINGERPRINT_ENDPOINTS`). The CSP in `apps/web/next.config.ts` must keep `https://9.acw.rest` in `script-src`/`connect-src` and `worker-src blob:`.
- Clerk authentication uses `@clerk/nextjs` with `clerkMiddleware()` in `apps/web/proxy.ts`. Auth controls and all Clerk pages use `AppClerkProvider` from `apps/web/components/clerk-provider.tsx` (shadcn theme from `@clerk/ui`; sign-in/up/out URLs and task routes are configured there) so Clerk's client SDK loads only on those surfaces. App pages live under `apps/web/app/(app)/` with the shared nav and Fingerprint provider; OAuth pages (`/oauth/consent`, `/oauth/device`, `/sso-callback`) live under `apps/web/app/(oauth)/` with a minimal layout and `strict-origin-when-cross-origin` referrer metadata. Never expose `CLERK_SECRET_KEY` to client code; the CSP in `apps/web/next.config.ts` must keep Clerk's frontend/server hosts allowed in `script-src`, `connect-src`, `img-src`, `frame-src`, and `form-action`.

we do not take shortcuts here, do the work or do nothing

# Testing and verification

`docs/testing.md` is the manual; this section is the contract. Always run the
full fast gate after every change — not only when asked:

```bash
bun run test           # Vitest unit/component tests
bun run check          # bun check + workspace typecheck
bun run lint           # strict bun lint (type-aware, warnings are errors)
bun run fmt:check      # bun fmt --check (run `bun run fmt` to fix)
bun run mutation:check # Parrot static test-quality audit
```

For any UI, CSS, accessibility, route, or head/meta change also run:

```bash
bun run audit:a11y     # build + axe, mobile, keyboard, no-JS, links, headers
bun run audit          # full axe + Lighthouse budgets before claiming done
bun run budget         # client byte budgets + secret scan (after build)
```

- Run `bun run mutation` (Parrot mutation testing through Vitest) before
  claiming a test protects behaviour.
- Use the `playwright` MCP server (configured in `opencode.json` and
  `.mcp.json`) for interactive browser checks while developing.
- Fix the root cause; never skip, delete, weaken, or reconfigure a failing
  test, lint rule, audit check, or budget to get green. Never suppress a
  diagnostic or add `any`/casts to quiet it.
- Tests use Vitest with explicit imports from `vitest`; component tests opt
  into jsdom with `// @vitest-environment jsdom`, clean up after themselves,
  and use `expectNoAxeViolations` from `apps/web/test/a11y.ts` where useful.
- Use Bun only (`bun`, `bunx --bun` only for uninstalled tools, `process.execPath`
  for spawns, never `node`/`npm`/`npx`/`pnpm`/`yarn`). The environment blocks
  the Node toolchain.
- Do not stop at green until the build, tests, lint, format check, mutation
  check, budget, and (for UI work) browser audits all pass.
