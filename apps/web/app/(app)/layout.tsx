import { Analytics } from "@vercel/analytics/next"
import { SpeedInsights } from "@vercel/speed-insights/next"

import { FingerprintClientProvider } from "@/components/fingerprint-provider"
import Nav from "@/components/nav"

// Analytics and Speed Insights are served by Vercel; loading their scripts
// anywhere else only produces 404 console errors. Keep them off the
// security-sensitive OAuth pages, which use the (oauth) layout instead.
const onVercel = process.env.VERCEL === "1"

export default function AppLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <FingerprintClientProvider>
      <Nav />
      <main>{children}</main>
      {onVercel ? (
        <>
          <Analytics />
          <SpeedInsights />
        </>
      ) : null}
    </FingerprintClientProvider>
  )
}
