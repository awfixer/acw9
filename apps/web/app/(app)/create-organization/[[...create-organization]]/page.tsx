import { CreateOrganization } from "@clerk/nextjs"
import { auth } from "@clerk/nextjs/server"

import { ClerkPage } from "@/components/clerk-page"

export default async function CreateOrganizationPage() {
  await auth.protect()

  return (
    <ClerkPage>
      <CreateOrganization />
    </ClerkPage>
  )
}
