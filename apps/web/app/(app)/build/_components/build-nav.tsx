"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useCallback, useEffect, useState } from "react"

import { cn } from "@workspace/ui/lib/utils"

import styles from "../build.module.css"
import { BUILD_GITHUB_URL, BUILD_NAV_ITEMS } from "./build-data"
import { BuildMark, GithubIcon } from "./build-icons"

export function BuildNav() {
  const pathname = usePathname()
  const [openForPath, setOpenForPath] = useState<string | null>(null)
  const menuOpen = openForPath === pathname
  const closeMenu = useCallback(() => {
    setOpenForPath(null)
  }, [])

  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenForPath(null)
    }
    if (menuOpen) {
      document.body.style.overflow = "hidden"
      window.addEventListener("keydown", onKeyDown)
    }
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener("keydown", onKeyDown)
    }
  }, [menuOpen])

  return (
    <>
      <header className={styles.topbar}>
        <Link
          href="/build"
          className={styles.topbarLogo}
          aria-label="Build home"
        >
          <BuildMark />
        </Link>
        <a
          className={styles.topbarGithub}
          href={BUILD_GITHUB_URL}
          target="_blank"
          rel="noreferrer"
          aria-label="Build on GitHub"
        >
          <GithubIcon />
        </a>
        <button
          type="button"
          className={styles.menuToggle}
          aria-expanded={menuOpen}
          aria-controls="build-site-menu"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          onClick={() => {
            setOpenForPath(menuOpen ? null : pathname)
          }}
        >
          <span className={styles.menuLine} />
          <span className={styles.menuLine} />
        </button>
      </header>

      <aside className={styles.sidebar}>
        <Link
          href="/build"
          className={styles.sidebarLogo}
          aria-label="Build home"
        >
          <BuildMark />
        </Link>
        <nav aria-label="Build">
          <ul className={styles.sidebarList}>
            {BUILD_NAV_ITEMS.map((item, index) => {
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`)
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    prefetch={false}
                    className={cn(
                      styles.sidebarLink,
                      active && styles.navActive,
                    )}
                    aria-current={active ? "page" : undefined}
                  >
                    <span className={styles.navIndex} aria-hidden="true">
                      [{index + 1}]
                    </span>
                    <span>{item.label}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
      </aside>

      <a
        className={styles.desktopGithub}
        href={BUILD_GITHUB_URL}
        target="_blank"
        rel="noreferrer"
        aria-label="Build on GitHub"
      >
        <GithubIcon />
      </a>

      <div id="build-site-menu" className={styles.menuSheet} hidden={!menuOpen}>
        <nav aria-label="Build menu">
          <ul className={styles.menuList}>
            {BUILD_NAV_ITEMS.map((item, index) => {
              const active =
                pathname === item.href || pathname.startsWith(`${item.href}/`)
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    prefetch={false}
                    className={cn(styles.menuLink, active && styles.navActive)}
                    aria-current={active ? "page" : undefined}
                    onClick={closeMenu}
                  >
                    <span className={styles.menuIndex} aria-hidden="true">
                      [{index + 1}]
                    </span>
                    <span>{item.label}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>
      </div>
    </>
  )
}
