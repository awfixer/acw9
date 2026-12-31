"use client"

import { useEffect, useRef } from "react"
import { useVisitorData } from "@fingerprint/react"

// Give the page time to become interactive before starting the agent's
// fingerprinting work; interactions trigger it sooner.
export const FINGERPRINT_IDENTIFY_DELAY_MS = 4000

const INTERACTION_EVENTS = ["pointerdown", "keydown", "touchstart"] as const

export function FingerprintIdentify() {
  const { data, error, getData } = useVisitorData({ immediate: false })
  const requested = useRef(false)
  const loggedVisitorId = useRef<string | null>(null)

  useEffect(() => {
    let timer: number | undefined
    const identify = () => {
      if (requested.current) return
      requested.current = true
      window.clearTimeout(timer)
      for (const event of INTERACTION_EVENTS) {
        window.removeEventListener(event, identify)
      }
      void getData().catch(() => {})
    }

    if (!requested.current) {
      timer = window.setTimeout(identify, FINGERPRINT_IDENTIFY_DELAY_MS)
      for (const event of INTERACTION_EVENTS) {
        window.addEventListener(event, identify)
      }
    }

    return () => {
      window.clearTimeout(timer)
      for (const event of INTERACTION_EVENTS) {
        window.removeEventListener(event, identify)
      }
    }
  }, [getData])

  useEffect(() => {
    if (data?.visitor_id === undefined) return
    if (loggedVisitorId.current === data.visitor_id) return
    loggedVisitorId.current = data.visitor_id
    console.log("Visitor ID:", data.visitor_id)
    console.log("Event ID:", data.event_id)
  }, [data])

  useEffect(() => {
    if (error === undefined) return
    console.error("Fingerprint identification failed:", error.message)
  }, [error])

  return null
}
