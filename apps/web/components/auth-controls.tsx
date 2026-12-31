"use client"

import { SignInButton, SignUpButton, UserButton, useAuth } from "@clerk/nextjs"

import { cn } from "@workspace/ui/lib/utils"

import { dashHref } from "@/lib/hosts"

import { AppClerkProvider } from "./clerk-provider"
import styles from "./nav.module.css"

export interface AuthControlsProps {
  isDash: boolean
  hostname: string
  onNavigate: () => void
}

function ClerkAuthControls({
  isDash,
  hostname,
  onNavigate,
}: AuthControlsProps) {
  const { isLoaded, isSignedIn } = useAuth()

  if (!isLoaded) return null

  if (isSignedIn) {
    return (
      <>
        {!isDash && (
          <a
            href={dashHref("/", hostname)}
            className={styles.caps}
            onClick={onNavigate}
          >
            Dashboard
          </a>
        )}
        <div className={styles.drawerAuthUser}>
          <UserButton />
        </div>
      </>
    )
  }

  return (
    <>
      <SignInButton mode="redirect">
        <button type="button" className={styles.caps} onClick={onNavigate}>
          Sign in
        </button>
      </SignInButton>
      <SignUpButton mode="redirect">
        <button
          type="button"
          className={cn(styles.drawerAuthPrimary, styles.caps)}
          onClick={onNavigate}
        >
          Sign up
        </button>
      </SignUpButton>
    </>
  )
}

export function AuthControls(props: AuthControlsProps) {
  return (
    <AppClerkProvider>
      <ClerkAuthControls {...props} />
    </AppClerkProvider>
  )
}
