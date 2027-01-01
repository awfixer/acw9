import { UserProfile } from "@clerk/nextjs"
import { auth } from "@clerk/nextjs/server"

import { ClerkPage } from "@/components/clerk-page"

export default async function AccountPage() {
  await auth.protect()

  return (
    <ClerkPage>
      <UserProfile />
    </ClerkPage>
  )
}
