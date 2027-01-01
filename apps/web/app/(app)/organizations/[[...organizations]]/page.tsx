import { OrganizationList } from "@clerk/nextjs"
import { auth } from "@clerk/nextjs/server"

import { ClerkPage } from "@/components/clerk-page"

export default async function OrganizationsPage() {
  await auth.protect()

  return (
    <ClerkPage>
      <OrganizationList />
    </ClerkPage>
  )
}
