import { Waitlist } from "@clerk/nextjs"

import { ClerkPage } from "@/components/clerk-page"

export default function WaitlistPage() {
  return (
    <ClerkPage>
      <Waitlist />
    </ClerkPage>
  )
}
