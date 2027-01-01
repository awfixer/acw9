import { OrganizationProfile } from "@clerk/nextjs"
import { auth } from "@clerk/nextjs/server"

import { ClerkPage } from "@/components/clerk-page"

export default async function OrganizationProfilePage() {
  await auth.protect()

  return (
    <ClerkPage>
      <OrganizationProfile />
    </ClerkPage>
  )
}
