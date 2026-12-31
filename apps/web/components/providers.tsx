"use client"

import type { ReactNode } from "react"

import { FingerprintClientProvider } from "./fingerprint-provider"
import { ThemeProvider } from "./theme-provider"

export function Providers({ children }: { children: ReactNode }) {
  return (
    <FingerprintClientProvider>
      <ThemeProvider>{children}</ThemeProvider>
    </FingerprintClientProvider>
  )
}
