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
- Clerk authentication uses `@clerk/nextjs` with `clerkMiddleware()` in `apps/web/proxy.ts`. Auth controls and all Clerk pages use `AppClerkProvider` from `apps/web/components/clerk-provider.tsx` (shadcn theme from `@clerk/ui`; sign-in/up/out URLs and task routes are configured there) so Clerk's client SDK loads only on those surfaces. App pages live under `apps/web/app/(app)/` with the shared nav and Fingerprint provider; OAuth pages (`/oauth/consent`, `/oauth/device`, `/sso-callback`) live under `apps/web/app/(oauth)/` with a minimal layout and `strict-origin-when-cross-origin` referrer metadata. Never expose `CLERK_SECRET_KEY` to client code; the CSP in `apps/web/next.config.ts` must keep Clerk's frontend/server hosts allowed in `script-src`, `connect-src`, `img-src`, `frame-src`, and `form-action`, and keep loopback OAuth redirects (`http://127.0.0.1:*`, `http://localhost:*`) allowed in `form-action` for the CLI consent flow.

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

# CLI (`cli/`)

The `acw` CLI and TUI live in `cli/` as a standalone Cargo workspace (edition 2024, resolver 3); it is not part of the Bun/Turbo workspace.

- No shortcuts. Do the work. Update this file as the project changes — a stale file is worse than no file. Interview and ask; do not assume. Always ask questions.
- Workspace members: `cli/crates/auth` (`acw-auth`) and `cli/crates/cli` (binary `acw`).
- `clerk-rs` is declared in `cli/Cargo.toml` `[workspace.dependencies]` and used by `crates/auth` (token verification helper).
- Plain `acw` opens the ratatui TUI. Subcommands are scriptable: stdout carries results, diagnostics go to stderr.
- `acw auth login [--no-browser]` runs Clerk OAuth authorization code + PKCE with a loopback callback.
  - Default issuer: `https://clerk.acw.rest`; public OAuth app `acw CLI`, client id `YeMuH6EuDLqWwFaa`.
  - Overrides: `ACW_CLERK_ISSUER`, `ACW_CLERK_CLIENT_ID`, `ACW_CLERK_SCOPES`.
  - The Clerk production instance redirects consent to `https://acw.rest/oauth/consent` (verified via FAPI `/environment` `oauth_consent_url`).
  - Credentials are stored at `${XDG_CONFIG_HOME:-$HOME/.config}/acw/auth.json` with mode 0600.
- `acw fetch <key>` streams raw object bytes to stdout from private Tigris bucket `build-objects` via `aws-sdk-s3`.
  - Tigris has no official Rust SDK (their SDK is TypeScript/Go); Rust uses the S3-compatible API at `https://t3.storage.dev`.
  - Credentials: `TIGRIS_STORAGE_ACCESS_KEY_ID` and `TIGRIS_STORAGE_SECRET_ACCESS_KEY` (optional `TIGRIS_STORAGE_SESSION_TOKEN`, `TIGRIS_STORAGE_BUCKET`, `TIGRIS_STORAGE_ENDPOINT`; AWS_* fallbacks exist).
  - The binary reads process environment only; for dev, source the gitignored `cli/.env` (`set -a; source .env; set +a` from `cli/`). Future: secrets/config like `.env` should live somewhere gated by Clerk auth instead of locally.
  - `test/girl` is aliased to `test/girl.jpg`.
- Environment files are gitignored and must stay out of git: `cli/.env` (Tigris/AWS variables: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_ENDPOINT_URL_IAM`, `AWS_REGION`, `TIGRIS_STORAGE_ACCESS_KEY_ID`, `TIGRIS_STORAGE_SECRET_ACCESS_KEY`, `TIGRIS_STORAGE_ENDPOINT`) and `apps/web/.env.local` (Clerk/fingerprint variables). Never drop variables from either file when reorganizing.
- Verify from `cli/` with `cargo test --workspace` and `cargo check --workspace`.
