<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Project directives

- This website is built on Vercel. We are on the free plan right now and will upgrade to Pro. What Vercel provides we shall use — prefer Vercel's platform features and services over building our own equivalents.
- Do not write code for something the browser already provides.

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
