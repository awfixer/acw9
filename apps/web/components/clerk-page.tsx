"use client"

import { Suspense, type ReactNode } from "react"

import { AppClerkProvider } from "./clerk-provider"

export function ClerkPage({ children }: { children: ReactNode }) {
  return (
    <AppClerkProvider>
      <div className="flex min-h-svh items-center justify-center p-6">
        <Suspense>{children}</Suspense>
      </div>
    </AppClerkProvider>
  )
}
