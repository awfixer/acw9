import type { Metadata } from "next"
import { Suspense } from "react"

import { AppClerkProvider } from "@/components/clerk-provider"

import { OAuthSSOCallback } from "../oauth-clerk"

export const metadata: Metadata = {
  referrer: "strict-origin-when-cross-origin",
  robots: { index: false, follow: false },
}

export default function SSOCallbackPage() {
  return (
    <AppClerkProvider>
      <Suspense>
        <OAuthSSOCallback />
      </Suspense>
    </AppClerkProvider>
  )
}
