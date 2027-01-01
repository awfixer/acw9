import type { Metadata } from "next"

import { SupportForm } from "@/components/support-form"

export const metadata: Metadata = {
  title: "Support — acw",
}

export default function SupportPage() {
  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <div className="flex w-full max-w-md flex-col gap-6">
        <div className="flex flex-col gap-2 text-center">
          <h1 className="text-2xl font-medium">Support</h1>
          <p className="text-sm text-muted-foreground">
            Ask for help with Build, UMCP, or your account.
          </p>
        </div>
        <SupportForm />
      </div>
    </div>
  )
}
