import { SignIn } from "@clerk/nextjs"

import { ClerkPage } from "@/components/clerk-page"

export default function SignInPage() {
  return (
    <ClerkPage>
      <SignIn />
    </ClerkPage>
  )
}
