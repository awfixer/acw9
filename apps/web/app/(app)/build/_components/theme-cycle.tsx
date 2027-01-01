"use client"

import { useTheme } from "next-themes"

import styles from "../build.module.css"

type ThemeName = "system" | "light" | "dark"

const NEXT_THEME: Record<ThemeName, ThemeName> = {
  system: "light",
  light: "dark",
  dark: "system",
}

function SunIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="8" cy="8" r="3" stroke="currentColor" />
      <path
        d="M8 1.5V3M8 13V14.5M1.5 8H3M13 8H14.5M3.4 3.4L4.5 4.5M11.5 11.5L12.6 12.6M12.6 3.4L11.5 4.5M4.5 11.5L3.4 12.6"
        stroke="currentColor"
      />
    </svg>
  )
}

function MoonIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M13 9.6A5.4 5.4 0 0 1 6.4 3a5.5 5.5 0 1 0 6.6 6.6Z"
        stroke="currentColor"
      />
    </svg>
  )
}

function normalizeTheme(value: string | undefined): ThemeName {
  if (value === "light" || value === "dark") return value
  return "system"
}

export function ThemeCycle() {
  const { theme, setTheme } = useTheme()
  const next = NEXT_THEME[normalizeTheme(theme)]

  return (
    <button
      type="button"
      aria-label="Toggle theme"
      onClick={() => {
        setTheme(next)
      }}
    >
      <span className={styles.themeSun}>
        <SunIcon />
      </span>
      <span className={styles.themeMoon}>
        <MoonIcon />
      </span>
    </button>
  )
}
