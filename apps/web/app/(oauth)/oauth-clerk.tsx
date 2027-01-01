"use client"

import {
  AuthenticateWithRedirectCallback,
  OAuthConsent,
  OAuthDeviceVerification,
  useAuth,
} from "@clerk/nextjs"
import { useEffect } from "react"

import { redirectToSignIn } from "./oauth-redirect"

export function OAuthConsentGate() {
  const { isLoaded, isSignedIn } = useAuth()

  useEffect(() => {
    if (!isLoaded || isSignedIn) return
    redirectToSignIn()
  }, [isLoaded, isSignedIn])

  if (!isLoaded || !isSignedIn) return null

  return <OAuthConsent />
}

export function OAuthDeviceVerificationGate() {
  return <OAuthDeviceVerification />
}

export function OAuthSSOCallback() {
  return <AuthenticateWithRedirectCallback />
}
