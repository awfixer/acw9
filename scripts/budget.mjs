#!/usr/bin/env bun
// Client asset budgets + secret leak scan. Runs after `bun run build`: reads
// apps/web/.next/static and fails if the shipped client bytes exceed the
// ceilings or if a server secret appears in the bundle.
//
//   bun run budget
//
// Budgets are deliberately small and static (no browser needed). Raise one
// only with measured evidence in the change summary.
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { extname, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = resolve(fileURLToPath(new URL("..", import.meta.url)))
const CLIENT = resolve(ROOT, "apps/web/.next/static")
const REPORT = resolve(ROOT, "audit-results/budget.json")

const LIMITS = {
  // Raw bytes of every client .js file (measured baseline: ~656 KB before
  // Clerk; ~940 KB with Clerk's client SDK, which is lazy-loaded off the
  // initial page; ~1026.5 KB after adding TanStack Form (~72 KB) for the
  // support form; 1,038.2 KB / 1,063,113 bytes after the Build pages added the
  // Build nav, footer theme cycle, draggable wordmark, and nav footer-overlap
  // fade, so the ceiling is 1080 KB).
  totalJs: Number(process.env.BUDGET_JS_TOTAL || 1080 * 1024),
  // Largest single client .js file (measured baseline: ~231 KB).
  maxJsFile: Number(process.env.BUDGET_JS_FILE || 256 * 1024),
  // Raw bytes of every client .css file. Measured 40,019 bytes before the
  // legal pages; the `/legal` and `/legal/privacy` CSS module brought it to
  // 51,721 bytes. The Build shell + home CSS modules add 23,815 bytes and the
  // UMCP server list adds 636 bytes (76,172 bytes total), so the ceiling is
  // 78 KB.
  totalCss: Number(process.env.BUDGET_CSS_TOTAL || 78 * 1024),
  // Everything else under .next/static (fonts, images, favicon...; baseline
  // ~168 KB; 231,435 bytes after adding OpenMono and the Build/provider/tool
  // logo SVGs), so the ceiling is 300 KB.
  totalOther: Number(process.env.BUDGET_OTHER_TOTAL || 300 * 1024),
}

function walk(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const full = resolve(dir, entry)
    const stat = statSync(full)
    if (stat.isDirectory()) out.push(...walk(full))
    else out.push({ full, size: stat.size })
  }
  return out
}

const SECRET_NAME = /(SECRET|PASSWORD|TOKEN|API_KEY|PRIVATE_KEY)$/iu

function findSecretValues() {
  const values = []
  for (const [key, value] of Object.entries(process.env)) {
    if (!value || key.startsWith("NEXT_PUBLIC_")) continue
    if (!SECRET_NAME.test(key)) continue
    if (value.length >= 16) values.push({ key, value })
  }
  return values
}

function scanForSecretLeaks(files, secrets) {
  const leaks = []
  const textFiles = files.filter((file) =>
    /\.(js|mjs|css|html|json|txt|svg|webmanifest)$/u.test(file.full),
  )
  for (const file of textFiles) {
    if (file.size > 2 * 1024 * 1024) continue
    const text = readFileSync(file.full, "utf8")
    for (const { key, value } of secrets) {
      if (text.includes(value)) {
        leaks.push(`${relative(CLIENT, file.full)} contains ${key}`)
      }
    }
  }
  return leaks
}

if (!existsSync(CLIENT)) {
  console.error(
    "No .next/static build found. Run `bun run build` before the budget.",
  )
  process.exit(2)
}

const files = walk(CLIENT)
const shipped = files.filter((file) => !/\.(gz|br|map)$/u.test(file.full))
const jsFiles = shipped.filter((file) => extname(file.full) === ".js")
const cssFiles = shipped.filter((file) => extname(file.full) === ".css")
const otherFiles = shipped.filter(
  (file) => ![".js", ".css"].includes(extname(file.full)),
)

const sum = (list) => list.reduce((total, file) => total + file.size, 0)
const totals = {
  totalJs: sum(jsFiles),
  totalCss: sum(cssFiles),
  totalOther: sum(otherFiles),
}
const largestJs = jsFiles
  .map((file) => ({ file: relative(CLIENT, file.full), bytes: file.size }))
  .toSorted((a, b) => b.bytes - a.bytes)[0] ?? { file: null, bytes: 0 }

const failures = []
for (const [key, limit] of Object.entries({
  totalJs: LIMITS.totalJs,
  maxJsFile: LIMITS.maxJsFile,
  totalCss: LIMITS.totalCss,
  totalOther: LIMITS.totalOther,
})) {
  const actual = key === "maxJsFile" ? largestJs.bytes : totals[key]
  if (actual > limit) {
    failures.push(`${key} ${actual} bytes > ${limit} bytes`)
  }
}

const secrets = findSecretValues()
const leaks = scanForSecretLeaks(files, secrets)
for (const leak of leaks) failures.push(`secret leak: ${leak}`)

const report = {
  generatedAt: new Date().toISOString(),
  limits: LIMITS,
  totals,
  largestJs,
  files: shipped
    .map((file) => ({ file: relative(CLIENT, file.full), bytes: file.size }))
    .toSorted((a, b) => b.bytes - a.bytes),
  secretScan: { scannedSecrets: secrets.length, leaks },
  passed: failures.length === 0,
  failures,
}
mkdirSync(resolve(ROOT, "audit-results"), { recursive: true })
writeFileSync(REPORT, JSON.stringify(report, null, 2))

const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`
console.log(
  `Budget: JS ${kb(totals.totalJs)} / ${kb(LIMITS.totalJs)}, largest JS ${kb(largestJs.bytes)} (${largestJs.file ?? "none"}) / ${kb(LIMITS.maxJsFile)}, CSS ${kb(totals.totalCss)} / ${kb(LIMITS.totalCss)}, other ${kb(totals.totalOther)} / ${kb(LIMITS.totalOther)}`,
)
if (failures.length > 0) {
  console.error("Budget failed:")
  for (const failure of failures) console.error(`  ${failure}`)
  process.exit(1)
}
console.log("Budget passed.")
