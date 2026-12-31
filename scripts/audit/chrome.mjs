import { existsSync, readdirSync } from "node:fs"
import { join } from "node:path"

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  "/run/current-system/sw/bin/chromium",
  "/run/current-system/sw/bin/chromium-browser",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
]

function playwrightChrome() {
  const root = process.env.PLAYWRIGHT_BROWSERS_PATH
  if (root === undefined || !existsSync(root)) return
  const chromiumDirs = readdirSync(root)
    .filter((name) => /^chromium-\d+$/u.test(name))
    .toSorted()
    .toReversed()
  for (const dir of chromiumDirs) {
    for (const rel of [
      "chrome-linux64/chrome",
      "chrome-linux/chrome",
      "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
      "chrome-win/chrome.exe",
    ]) {
      const candidate = join(root, dir, rel)
      if (existsSync(candidate)) return candidate
    }
  }
}

export function findChrome() {
  const path =
    CHROME_CANDIDATES.find((candidate) => candidate && existsSync(candidate)) ??
    playwrightChrome()
  if (path === undefined) {
    throw new Error(
      "No Chromium/Chrome binary found. Set CHROME_PATH to a Chrome executable.",
    )
  }
  return path
}
