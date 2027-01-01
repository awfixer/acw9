import Link from "next/link"

export default function NotFound() {
  return (
    <main className="flex min-h-svh items-center justify-center p-6">
      <div className="flex flex-col items-center gap-3 text-center text-sm">
        <h1 className="text-2xl font-medium">404</h1>
        <p>This page could not be found.</p>
        <Link href="/" className="underline">
          Go home
        </Link>
      </div>
    </main>
  )
}
