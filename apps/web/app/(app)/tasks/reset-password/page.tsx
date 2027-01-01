import { TaskResetPassword } from "@clerk/nextjs"

import { ClerkPage } from "@/components/clerk-page"

export default function ResetPasswordTaskPage() {
  return (
    <ClerkPage>
      <TaskResetPassword redirectUrlComplete="/account" />
    </ClerkPage>
  )
}
