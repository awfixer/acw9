import type { Metadata } from "next"
import { Suspense } from "react"

import { AppClerkProvider } from "@/components/clerk-provider"

import { OAuthConsentGate } from "../../oauth-clerk"

export const metadata: Metadata = {
  referrer: "strict-origin-when-cross-origin",
  robots: { index: false, follow: false },
}

export default function OAuthConsentPage() {
  return (
    <AppClerkProvider>
      <Suspense>
        <OAuthConsentGate />
      </Suspense>
    </AppClerkProvider>
  )
}
