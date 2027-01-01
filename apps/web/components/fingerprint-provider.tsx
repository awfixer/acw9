"use client"

import { Fingerprint, FingerprintProvider } from "@fingerprint/react"
import type { ReactNode } from "react"

import { FingerprintIdentify } from "./fingerprint-identify"

// The public API key is safe to ship to the browser; the env vars let a
// deployment override these values without editing source.
const publicApiKey =
  process.env.NEXT_PUBLIC_FINGERPRINT_PUBLIC_API_KEY ?? "EFoYzwVHqc3HwcgABv8u"

export const FINGERPRINT_REGION = "us" as const

const endpoints = [
  process.env.NEXT_PUBLIC_FINGERPRINT_ENDPOINTS ?? "https://9.acw.rest",
]

type FingerprintStartOptions = Parameters<typeof Fingerprint.start>[0]
type FingerprintAgent = ReturnType<typeof Fingerprint.start>

// The JavaScript agent is a heavy third-party bundle. Start it only when the
// first identification request is made so the initial page load stays fast.
function createDeferredAgent() {
  let startOptions: FingerprintStartOptions | undefined
  let agent: FingerprintAgent | undefined

  const resolveAgent = () => {
    if (startOptions === undefined) {
      throw new Error("Fingerprint agent was used before it was started")
    }
    agent ??= Fingerprint.start(startOptions)
    return agent
  }

  return {
    start(options: FingerprintStartOptions): FingerprintAgent {
      startOptions = options
      return {
        get: (getOptions) => resolveAgent().get(getOptions),
        collect: (collectOptions) => resolveAgent().collect(collectOptions),
      }
    },
  }
}

const providerOptions = {
  apiKey: publicApiKey,
  region: FINGERPRINT_REGION,
  endpoints,
  customAgent: createDeferredAgent(),
}

export function FingerprintClientProvider({
  children,
}: {
  children: ReactNode
}) {
  return (
    <FingerprintProvider {...providerOptions}>
      <FingerprintIdentify />
      {children}
    </FingerprintProvider>
  )
}
