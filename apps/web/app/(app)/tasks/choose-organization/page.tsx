import { TaskChooseOrganization } from "@clerk/nextjs"

import { ClerkPage } from "@/components/clerk-page"

export default function ChooseOrganizationTaskPage() {
  return (
    <ClerkPage>
      <TaskChooseOrganization redirectUrlComplete="/account" />
    </ClerkPage>
  )
}
