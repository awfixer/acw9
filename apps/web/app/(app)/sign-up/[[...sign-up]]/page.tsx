import { SignUp } from "@clerk/nextjs"

import { ClerkPage } from "@/components/clerk-page"

export default function SignUpPage() {
  return (
    <ClerkPage>
      <SignUp />
    </ClerkPage>
  )
}
