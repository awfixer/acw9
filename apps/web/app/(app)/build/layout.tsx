import localFont from "next/font/local"

import { BuildShell } from "./_components/build-shell"

const openMono = localFont({
  src: [
    {
      path: "./fonts/openmono-regular.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "./fonts/openmono-bold.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  variable: "--font-build-mono",
  display: "swap",
})

export default function BuildLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <div className={openMono.variable}>
      <BuildShell>{children}</BuildShell>
    </div>
  )
}
