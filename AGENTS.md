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
- Clerk authentication uses `@clerk/nextjs` with `clerkMiddleware()` in `apps/web/proxy.ts`. Auth controls and all Clerk pages use `AppClerkProvider` from `apps/web/components/clerk-provider.tsx` (shadcn theme from `@clerk/ui`; sign-in/up/out URLs and task routes are configured there) so Clerk's client SDK loads only on those surfaces. App pages live under `apps/web/app/(app)/` with the shared nav and Fingerprint provider; OAuth pages (`/oauth/consent`, `/oauth/device`, `/sso-callback`) live under `apps/web/app/(oauth)/` with a minimal layout and `strict-origin-when-cross-origin` referrer metadata. Never expose `CLERK_SECRET_KEY` to client code; the CSP in `apps/web/next.config.ts` must keep Clerk's frontend/server hosts allowed in `script-src`, `connect-src`, `img-src`, `frame-src`, and `form-action`, and keep loopback OAuth redirects (`http://127.0.0.1:*`, `http://localhost:*`) allowed in `form-action` for the CLI consent flow. The CI browser audit needs Clerk too: repository Actions secrets `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` and `CLERK_SECRET_KEY` hold the Clerk dev-instance keys and are passed at workflow level in `.github/workflows/ci.yml`.
- `/support` uses TanStack Form (`@tanstack/react-form`) with the shared valibot schema in `apps/web/lib/support.ts` (topics: build, umcp, account) and posts to `POST /api/support`. The route is BotID-protected (`/api/*` POST), enforces same-origin and a 5-requests/10-minute in-memory per-IP rate limit, re-validates with valibot, and sends through Resend to `support@acw.rest` from `support@acw.rest` (override with `RESEND_FROM_EMAIL`). `RESEND_API_KEY` lives in the Vercel `acw9` project env (production/preview/development) and local `apps/web/.env.local`; a missing key fails closed with 503. The sending key is restricted to `acw.rest` with `sending_access`.
- The client JS budget in `scripts/budget.mjs` is 1080 KB (measured 1038.2 KB / 1,063,113 bytes after adding the Build nav, footer theme cycle, draggable wordmark, and site-wide nav footer-overlap fade). The CSS budget is 78 KB (measured 74.4 KB / 76,172 bytes after the UMCP server list added 636 bytes to the 75,536-byte Build shell/home baseline). The audit route roster is `/, /build, /build/plans, /build/models, /build/enterprise, /build/docs, /umcp, /support, /legal, /legal/privacy` in `scripts/audit/routes.mjs`; add new page routes there.
- The Build pages (`/build`, `/build/plans`, `/build/models`, `/build/enterprise`, `/build/docs`) live under `apps/web/app/(app)/build/` behind a shared `layout.tsx` (`BuildShell`) that renders an opencode.ai-inspired Build nav (desktop sidebar with numbered links; mobile topbar + menu sheet, mirrored in `build-nav.tsx`) and a Build footer (`build-footer.tsx`: footer links, status indicator, theme cycle, draggable BUILD wordmark in `wordmark.tsx`). Home is `page.tsx` with `home.module.css`; subpages share `build.module.css`. Build pages self-host OpenMono from `build/fonts/` via `next/font/local`, use local provider/tool logo masks under `apps/web/public/build/` (plus `avatar-awfixer.png`), and support both light/dark themes through `.dark` tokens scoped to `.shell`. Plans are Base $25, Pro $100, Ultra $250, Max $500 per month with no feature lists; docs says "all build docs ship compiled into build, just ask build"; enterprise links to `/support`. Do not edit the acw `Nav` except the site-wide footer-overlap fade: `Nav` measures its fixed mark/toolbar against every `<footer>` outside a dialog on scroll/resize/ResizeObserver and sets `footerHidden` + `inert` only while they overlap.
- Legal pages live at `/legal` and `/legal/privacy` (under `apps/web/app/(app)/legal/`). The privacy policy discloses every data-handling service and the open-source stack; update it whenever website technology, providers, or subprocessors change. acw's infrastructure subprocessors are Cloudflare, Vercel, AWS America, and Fly.io; Grafana Labs' public subprocessor list is reproduced at `/legal/privacy#grafana-subprocessors` and must be re-checked against `https://grafana.com/legal/list-of-subprocessors/` when it changes.
- The UMCP page (`/umcp`, `apps/web/app/(app)/umcp/page.tsx`) lists the two planned MCP servers from the sibling `../umcp` umbrella: `ex` (hex.pm and hexdocs.pm) at `ex.umcp.app/mcp` and `rs` (crates.io and docs.rs) at `rs.umcp.app/mcp`. Neither endpoint is live yet, so the page shows the URLs as plain code with a `Not live yet` status and no links; update it when either server deploys.

# API (`apps/api/`)

- The ACW API is an Elysia app deployed as the separate Vercel project `acw-api` (`prj_BWOduZIdEpf7j5A6kbHdb6V2ocdf`, root directory `apps/api`, framework `bun`) at `https://api.acw.rest`. The project is linked to `awfixer/acw9` (`master`), so pushes deploy it; `api.acw.rest` has an A record (`76.76.21.21`) in the Vercel-managed `acw.rest` DNS zone.
- `apps/api/vercel.json` sets `bunVersion` `1.5.0`, matching the root `vercel.json` and the workspace `packageManager`. `apps/api/src/server.ts` is the Vercel entrypoint: it must directly import `Elysia` from `"elysia"` and call `Bun.serve()` once at module startup. The Vercel Bun preset bundles with rolldown; the `@vercel/elysia` preset does not bundle workspace dependencies and fails at runtime with missing modules/conditional imports. `apps/api/src/application.ts` owns the Elysia app factory and routes; local dev is `cd apps/api && bun run dev`.
- Endpoints: `GET /` redirects to `https://acw.rest`; `GET /healthz` is public; `GET /v1/subscription` and `POST /v1/storage/credentials` both require a Clerk OAuth access token issued to the CLI OAuth client `YeMuH6EuDLqWwFaa`, overridable with `ACW_OAUTH_CLIENT_ID`; tokens from other OAuth clients are rejected. All responses are `Cache-Control: no-store` with `nosniff`/`no-referrer` headers; errors use JSON `{ error, message }` (401 also sends `WWW-Authenticate: Bearer`).
- `POST /v1/storage/credentials` fails closed unless the user has an active Clerk Billing subscription; missing, past-due, or non-active items return `403 subscription_required` with the subscription summary, and Clerk failures return `503`. While Clerk Billing is disabled the Backend API returns `billing_not_enabled`, which the gateway maps to no subscription: `GET /v1/subscription` returns 200 `inactive`/`none`, and credentials stay denied. Once Clerk Billing is enabled for users, the API's existing subscription lookup will treat an active plan item (e.g. `free_user`) as active.
- API environment variables live in the Vercel `acw-api` project (never in local `.env` files): `CLERK_SECRET_KEY`, `CLERK_PUBLISHABLE_KEY`, `ACW_OAUTH_CLIENT_ID`, `TIGRIS_STORAGE_ENDPOINT`, `TIGRIS_STORAGE_BUCKET` (optional `TIGRIS_STORAGE_SESSION_TOKEN`) plus the sensitive `TIGRIS_STORAGE_ACCESS_KEY_ID` and `TIGRIS_STORAGE_SECRET_ACCESS_KEY`. `apps/api/src/env.ts` validates them and fails closed with a configuration-error app (503 on `/v1/*`) when required values are missing.
- Tests live beside the code (`apps/api/src/*.test.ts`) and exercise the real Elysia request handler via `app.handle()` with a fake Clerk gateway; `vitest.config.mts` includes `apps/api/**/*.test.ts`.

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
- `acw subscription` calls `GET https://api.acw.rest/v1/subscription` with the stored Clerk OAuth access token and prints the subscription status.
- `acw fetch <key>` streams raw object bytes to stdout from private Tigris bucket `build-objects` via `aws-sdk-s3`.
  - Tigris has no official Rust SDK (their SDK is TypeScript/Go); Rust uses the S3-compatible API at `https://t3.storage.dev`.
  - `acw fetch` has no local Tigris credentials: it calls `POST https://api.acw.rest/v1/storage/credentials` with the stored OAuth token, gets the bucket settings (failing closed without an active subscription), and uses them for the S3 request.
  - The API base URL defaults to `https://api.acw.rest`; override with `ACW_API_URL` for local development.
  - `test/girl` is aliased to `test/girl.jpg`.
- Environment files are gitignored and must stay out of git: `apps/web/.env.local` (Clerk/fingerprint variables). `cli/.env` was removed after its Tigris credentials were uploaded to the Vercel `acw-api` project; the CLI reads no local secret file. Never drop variables from `apps/web/.env.local` when reorganizing.
- Verify from `cli/` with `cargo test --workspace` and `cargo check --workspace`.

# Extracted bot and workers (not integrated)

- `bot/` is the Elixir/Phoenix Kingdombot migrated from `../web/bot` (Fly.io app: Discord gateway, slash commands, bot API, gated status page). `workers/bot-edge/` is its Cloudflare interactions Worker (`discordbot.acw.rest`), `workers/install/` is the user-install OAuth + companion Worker (`install.acw.rest`), `workers/studio/` is the Sanity Studio assets Worker (`s.acw.rest`), and `Extensions/Discord/` is the Chromium companion extension. `bot/scripts/` holds the Discord Linked Roles setup script plus the `discord-role-migration.sql` and `app-logs-migration.sql` migrations.
- The old Solid dash app (`../web/src`, including `dash.acw.rest` and `verify.acw.rest`) was intentionally not migrated. These extracted projects are not wired into the Bun/Turbo workspace, the Next.js app, or the root env; root fmt/lint ignore them via `bunfig.toml`. Each owns its toolchain: `cd bot && MIX_ENV=test mix precommit`; `cd workers/bot-edge && bun run check`; `cd workers/install && bun run typecheck`; `cd workers/studio && bun run typecheck`.
- Bot CI and deploy live in `.github/workflows/bot-ci.yml` and `bot-deploy.yml` (path-scoped to `bot/**` and `workers/bot-edge/**`). Bot env templates are `bot/.env.example`, `workers/install/.env.example`, and `workers/bot-edge/.dev.vars.example`; never commit real values.
