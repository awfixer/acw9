import { SignUp } from "@clerk/nextjs"
import { Suspense } from "react"

import { AppClerkProvider } from "@/components/clerk-provider"

export default function SignUpPage() {
  return (
    <AppClerkProvider>
      <div className="flex min-h-svh items-center justify-center p-6">
        <Suspense>
          <SignUp />
        </Suspense>
      </div>
    </AppClerkProvider>
  )
}
