import Link from "next/link"

export default function UnauthorizedSignInPage() {
  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <div className="flex max-w-md flex-col gap-3 text-sm">
        <h1 className="font-medium">Session revoked</h1>
        <p>The session from the unrecognized device has been signed out.</p>
        <Link href="/sign-in" className="underline">
          Sign in again
        </Link>
      </div>
    </div>
  )
}
