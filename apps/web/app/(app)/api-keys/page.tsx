import { APIKeys } from "@clerk/nextjs"
import { auth } from "@clerk/nextjs/server"

import { ClerkPage } from "@/components/clerk-page"

export default async function APIKeysPage() {
  await auth.protect()

  return (
    <ClerkPage>
      <APIKeys />
    </ClerkPage>
  )
}
