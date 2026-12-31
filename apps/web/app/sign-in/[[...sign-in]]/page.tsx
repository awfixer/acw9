import { SignIn } from "@clerk/nextjs"
import { Suspense } from "react"

import { AppClerkProvider } from "@/components/clerk-provider"

export default function SignInPage() {
  return (
    <AppClerkProvider>
      <div className="flex min-h-svh items-center justify-center p-6">
        <Suspense>
          <SignIn />
        </Suspense>
      </div>
    </AppClerkProvider>
  )
}
