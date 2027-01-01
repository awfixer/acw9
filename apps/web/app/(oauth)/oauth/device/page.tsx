import { auth } from "@clerk/nextjs/server"
import type { Metadata } from "next"
import { Suspense } from "react"

import { AppClerkProvider } from "@/components/clerk-provider"

import { OAuthDeviceVerificationGate } from "../../oauth-clerk"

export const metadata: Metadata = {
  referrer: "strict-origin-when-cross-origin",
  robots: { index: false, follow: false },
}

export default async function OAuthDevicePage() {
  await auth.protect()

  return (
    <AppClerkProvider>
      <Suspense>
        <OAuthDeviceVerificationGate />
      </Suspense>
    </AppClerkProvider>
  )
}
