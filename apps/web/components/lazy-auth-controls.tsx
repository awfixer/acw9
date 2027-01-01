"use client"

import dynamic from "next/dynamic"

export const LazyAuthControls = dynamic(
  () => import("./auth-controls").then((module) => module.AuthControls),
  { ssr: false, loading: () => null },
)
