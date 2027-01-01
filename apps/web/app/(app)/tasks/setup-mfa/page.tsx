import { TaskSetupMFA } from "@clerk/nextjs"

import { ClerkPage } from "@/components/clerk-page"

export default function SetupMFATaskPage() {
  return (
    <ClerkPage>
      <TaskSetupMFA redirectUrlComplete="/account" />
    </ClerkPage>
  )
}
