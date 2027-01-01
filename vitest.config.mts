import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: {
    alias: [
      {
        find: "@workspace/ui/globals.css",
        replacement: fileURLToPath(
          new URL("./packages/ui/src/styles/globals.css", import.meta.url),
        ),
      },
      {
        find: "@workspace/ui",
        replacement: fileURLToPath(
          new URL("./packages/ui/src", import.meta.url),
        ),
      },
      {
        find: "@",
        replacement: fileURLToPath(new URL("./apps/web", import.meta.url)),
      },
    ],
  },
  test: {
    environment: "node",
    include: [
      "apps/api/**/*.test.ts",
      "apps/web/**/*.test.{ts,tsx}",
      "packages/**/*.test.{ts,tsx}",
      "scripts/**/*.test.ts",
    ],
  },
})
