"use client"

import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { useTheme } from "next-themes"
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react"
import { flushSync } from "react-dom"

import { cn } from "@workspace/ui/lib/utils"

import { siteHref } from "@/lib/hosts"
import {
  dashNavItemForPath,
  dashNavItems,
  dashTitleForPath,
  nearestEquivalentAngle,
  nearestNavItem,
  navItemForPath,
  navItems,
  navTitleForPath,
  type NavItem,
} from "@/lib/nav"

import { LazyAuthControls } from "./lazy-auth-controls"
import styles from "./nav.module.css"

const subscribeToNothing = () => () => {}
const DRAGGING_CLASS = styles.isDragging

const labelStyles = new Map<NavItem, CSSProperties>()
for (const item of [...navItems, ...dashNavItems]) {
  labelStyles.set(item, { transform: `rotate(${item.slot}deg)` })
}

function setDraggingClass(node: HTMLDivElement | null, dragging: boolean) {
  if (node === null || DRAGGING_CLASS === undefined) return
  node.classList.toggle(DRAGGING_CLASS, dragging)
}

/**
 * Browser-only values read through useSyncExternalStore so the server HTML
 * and the hydrated client agree during the first render.
 */
function useHostname(): string {
  return useSyncExternalStore(
    subscribeToNothing,
    () => window.location.hostname,
    () => "acw.rest",
  )
}

function DotsIcon() {
  return (
    <svg
      width="18"
      height="4"
      viewBox="0 0 18 4"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="8.575" cy="1.75" r="1.75" fill="currentColor" />
      <circle cx="15.401" cy="1.75" r="1.75" fill="currentColor" />
      <circle cx="1.75" cy="1.75" r="1.75" fill="currentColor" />
    </svg>
  )
}

function CloseIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 13 13"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12.05 1.4 10.65 0 6.02 4.62 1.4 0 0 1.4l4.62 4.62L0 10.65l1.4 1.4 4.62-4.62 4.63 4.62 1.4-1.4-4.62-4.63L12.05 1.4Z"
        fill="currentColor"
      />
    </svg>
  )
}

function SquareIcon() {
  return (
    <svg
      width="13"
      height="14"
      viewBox="0 0 13 14"
      fill="none"
      aria-hidden="true"
    >
      <rect x="0" y="0.2" width="12.8" height="12.8" fill="currentColor" />
    </svg>
  )
}

function StarIcon() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9 4.9 19.1"
        stroke="currentColor"
        strokeWidth="1.6"
      />
    </svg>
  )
}

interface DragState {
  pointerId: number
  active: boolean
  lastAngle: number
  startX: number
  startY: number
}

export interface NavProps {
  variant?: "site" | "dash"
  signedIn?: boolean
  /**
   * Called when the signed-in user chooses Sign out. Pass a Server Action
   * that clears the session so the caller stays the source of truth.
   */
  onSignOut?: () => Promise<void> | void
}

export default function Nav({
  variant = "site",
  signedIn = false,
  onSignOut,
}: NavProps) {
  const isDash = variant === "dash"
  const pathname = usePathname()
  const router = useRouter()
  const { resolvedTheme, setTheme } = useTheme()
  const hostname = useHostname()

  const items = isDash ? dashNavItems : navItems
  const activeItem = isDash
    ? dashNavItemForPath(pathname)
    : navItemForPath(pathname)
  const toolbarTitle = isDash
    ? dashTitleForPath(pathname)
    : navTitleForPath(pathname)

  const [panel, setPanel] = useState<"menu" | "info">("menu")
  const [drawerOpen, setDrawerOpen] = useState(false)
  // The drawer body is not rendered until it is first needed (hover/focus of
  // the toggle pre-mounts it, click mounts synchronously before showModal).
  const [drawerMounted, setDrawerMounted] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState(false)

  const dialogRef = useRef<HTMLDialogElement>(null)
  const wheelRef = useRef<HTMLDivElement>(null)
  const siteMarkRef = useRef<HTMLAnchorElement>(null)
  const toolbarRef = useRef<HTMLDivElement>(null)
  const infoToggleRef = useRef<HTMLButtonElement>(null)
  const infoCloseRef = useRef<HTMLButtonElement>(null)
  const previousPanelRef = useRef<"menu" | "info" | null>(null)
  const drawerMountedRef = useRef(false)
  const dragRef = useRef<DragState | null>(null)
  const rotationRef = useRef(90)
  const themeTransitionRef = useRef(0)
  const [footerOverlap, setFooterOverlap] = useState(false)

  // Fade the site-wide nav out whenever its fixed elements would visually
  // overlap a page footer, and bring it back as soon as they no longer do.
  useEffect(() => {
    let frame = 0

    const measure = () => {
      const navRects: DOMRect[] = []
      for (const element of [siteMarkRef.current, toolbarRef.current]) {
        if (!element) continue
        const rect = element.getBoundingClientRect()
        if (rect.width > 0 && rect.height > 0) navRects.push(rect)
      }
      const footerRects = [...document.querySelectorAll("footer")]
        .filter((footer) => !footer.closest("dialog"))
        .map((footer) => footer.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0)
      const overlap = navRects.some((nav) =>
        footerRects.some(
          (footer) =>
            footer.left < nav.right &&
            footer.right > nav.left &&
            footer.top < nav.bottom &&
            footer.bottom > nav.top,
        ),
      )
      setFooterOverlap(overlap)
    }

    const schedule = () => {
      if (frame !== 0) return
      frame = requestAnimationFrame(() => {
        frame = 0
        measure()
      })
    }

    measure()
    window.addEventListener("scroll", schedule, { passive: true })
    window.addEventListener("resize", schedule)
    const resizeObserver =
      typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null
    resizeObserver?.observe(document.body)
    return () => {
      if (frame !== 0) cancelAnimationFrame(frame)
      window.removeEventListener("scroll", schedule)
      window.removeEventListener("resize", schedule)
      resizeObserver?.disconnect()
    }
  }, [])

  // Keep the active label on the left-hand indicator whenever the route
  // changes. Rotation is written straight to the DOM: pointer drags never
  // re-render React, and the CSS transition handles the settle animation.
  const activeAngle = activeItem?.angle ?? 90
  useEffect(() => {
    const target = nearestEquivalentAngle(rotationRef.current, activeAngle)
    rotationRef.current = target
    const wheel = wheelRef.current
    if (wheel) wheel.style.transform = `rotate(${target}deg)`
  }, [activeAngle])

  // Focus follows the drawer panels: entering the info pane moves focus to
  // its close button (the info button just went inert), and returning to the
  // menu restores focus to the info button so keyboard users keep their place.
  useEffect(() => {
    const previous = previousPanelRef.current
    if (panel === "info") {
      infoCloseRef.current?.focus()
    } else if (previous === "info" && drawerOpen) {
      infoToggleRef.current?.focus()
    }
    previousPanelRef.current = panel
  }, [panel, drawerOpen])

  function mountDrawer() {
    if (drawerMountedRef.current) return
    drawerMountedRef.current = true
    setDrawerMounted(true)
  }

  function openDrawer() {
    const dialog = dialogRef.current
    if (!dialog) return
    setPanel("menu")
    if (!drawerMountedRef.current) {
      drawerMountedRef.current = true
      flushSync(() => {
        setDrawerMounted(true)
      })
    }
    if (!dialog.open) dialog.showModal()
    setDrawerOpen(true)
  }

  const closeDrawer = useCallback(() => {
    const dialog = dialogRef.current
    if (dialog?.open === true) dialog.close()
    setDrawerOpen(false)
    setPanel("menu")
  }, [])

  const setWheelRef = useCallback((node: HTMLDivElement | null) => {
    wheelRef.current = node
    if (node) node.style.transform = `rotate(${rotationRef.current}deg)`
  }, [])

  function handleDialogClosed() {
    setDrawerOpen(false)
    setPanel("menu")
    dragRef.current = null
    setDraggingClass(wheelRef.current, false)
  }

  function toggleTheme(event: ReactMouseEvent<HTMLButtonElement>) {
    const next = resolvedTheme === "dark" ? "light" : "dark"
    const root = document.documentElement
    const rect = event.currentTarget.getBoundingClientRect()
    root.style.setProperty(
      "--vt-x",
      `${Math.round(rect.left + rect.width / 2)}px`,
    )
    root.style.setProperty(
      "--vt-y",
      `${Math.round(rect.top + rect.height / 2)}px`,
    )
    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches
    if (
      prefersReducedMotion ||
      typeof document.startViewTransition !== "function"
    ) {
      setTheme(next)
      return
    }
    const transitionId = ++themeTransitionRef.current
    root.classList.add("is-nav-theme-transition")
    const cleanup = () => {
      if (themeTransitionRef.current === transitionId) {
        root.classList.remove("is-nav-theme-transition")
      }
    }
    const transition = document.startViewTransition(() => {
      flushSync(() => {
        setTheme(next)
      })
    })
    transition.finished.then(cleanup, cleanup)
  }

  async function handleSignOut() {
    if (signingOut) return
    setSignOutError(false)
    setSigningOut(true)
    try {
      await onSignOut?.()
      closeDrawer()
      if (isDash) {
        window.location.assign(siteHref("/", hostname))
      } else {
        router.push("/")
        router.refresh()
      }
    } catch (cause) {
      console.error("sign out failed", cause)
      setSignOutError(true)
    } finally {
      setSigningOut(false)
    }
  }

  function getPointerAngle(clientX: number, clientY: number): number | null {
    const wheel = wheelRef.current
    if (!wheel) return null
    const rect = wheel.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    return (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI
  }

  function onPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return
    const target = event.target
    if (target instanceof Element && target.closest("a, button")) return
    const angle = getPointerAngle(event.clientX, event.clientY)
    if (angle === null) return

    dragRef.current = {
      pointerId: event.pointerId,
      active: false,
      lastAngle: angle,
      startX: event.clientX,
      startY: event.clientY,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function onPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    if (!drag.active) {
      const dx = event.clientX - drag.startX
      const dy = event.clientY - drag.startY
      if (dx * dx + dy * dy < 16) return
      drag.active = true
      setDraggingClass(wheelRef.current, true)
    }
    const angle = getPointerAngle(event.clientX, event.clientY)
    if (angle === null) return
    let delta = angle - drag.lastAngle
    if (delta > 180) delta -= 360
    if (delta < -180) delta += 360
    drag.lastAngle = angle
    rotationRef.current += delta
    const wheel = wheelRef.current
    if (wheel) wheel.style.transform = `rotate(${rotationRef.current}deg)`
  }

  function finishDrag(
    event: ReactPointerEvent<HTMLDivElement>,
    cancelled: boolean,
  ) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const target = event.currentTarget
    if (target.hasPointerCapture(event.pointerId)) {
      target.releasePointerCapture(event.pointerId)
    }
    dragRef.current = null
    if (!drag.active) return

    const wheel = wheelRef.current
    setDraggingClass(wheel, false)
    if (cancelled) return

    const { item, angle } = nearestNavItem(rotationRef.current, items)
    rotationRef.current = angle
    if (wheel) wheel.style.transform = `rotate(${angle}deg)`
    router.push(item.to)
    closeDrawer()
  }

  function onPointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    finishDrag(event, false)
  }

  function onPointerCancel(event: ReactPointerEvent<HTMLDivElement>) {
    finishDrag(event, true)
  }

  return (
    <div className={cn(styles.root, footerOverlap && styles.footerHidden)}>
      <header inert={footerOverlap}>
        <Link
          ref={siteMarkRef}
          href={isDash ? "/dash" : "/"}
          className={styles.siteMark}
          aria-label={isDash ? "Dashboard overview" : "acw home"}
        >
          acw
        </Link>

        <div
          ref={toolbarRef}
          className={cn(styles.toolbar, drawerOpen && styles.isHidden)}
        >
          <button
            className={styles.toolbarSquare}
            type="button"
            onClick={toggleTheme}
          >
            <SquareIcon />
            <span className={styles.srOnly}>Toggle dark mode</span>
          </button>
          <button
            className={styles.toolbarToggle}
            type="button"
            onClick={openDrawer}
            onPointerEnter={mountDrawer}
            onFocus={mountDrawer}
            aria-label={`Open menu — ${toolbarTitle}`}
            aria-haspopup="dialog"
            aria-controls="site-nav-dialog"
            aria-expanded={drawerOpen}
            // The statically prerendered not-found page carries the
            // /_not-found pathname on the server but the real URL on the
            // client; let the client title win without a hydration error.
            suppressHydrationWarning
          >
            <span
              className={cn(styles.toolbarLabel, styles.caps, styles.etec)}
              suppressHydrationWarning
            >
              {toolbarTitle}
            </span>
            <span className={styles.toolbarDots} aria-hidden="true">
              <DotsIcon />
            </span>
          </button>
        </div>
      </header>

      <dialog
        ref={dialogRef}
        id="site-nav-dialog"
        className={cn(styles.navDialog, panel === "info" && styles.isInfo)}
        aria-label="Navigation menu"
        closedby="any"
        onClose={handleDialogClosed}
      >
        {drawerMounted && (
          <>
            <nav
              className={styles.drawer}
              aria-label="Main"
              inert={panel === "info"}
            >
              <header className={styles.drawerHeader}>
                <button
                  className={styles.drawerSquare}
                  type="button"
                  onClick={toggleTheme}
                >
                  <SquareIcon />
                  <span className={styles.srOnly}>Toggle dark mode</span>
                </button>
                <div
                  className={cn(styles.drawerTitle, styles.caps, styles.etec)}
                >
                  acw
                </div>
                <button
                  className={styles.drawerClose}
                  type="button"
                  onClick={closeDrawer}
                >
                  <CloseIcon />
                  <span className={styles.srOnly}>Close menu</span>
                </button>
              </header>

              <div
                className={styles.drawerMain}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerCancel}
              >
                <div className={styles.navCircle}>
                  <div className={styles.navCircleInner} />
                  <div className={styles.navIndicator} />
                </div>

                <div className={styles.navWheel} ref={setWheelRef}>
                  {items.map((item: NavItem) => {
                    const active = activeItem?.to === item.to
                    return (
                      <Link
                        key={item.to}
                        href={item.to}
                        prefetch={false}
                        className={cn(
                          styles.navLabel,
                          styles.caps,
                          active && styles.active,
                        )}
                        style={labelStyles.get(item)}
                        aria-current={active ? "page" : undefined}
                        onClick={closeDrawer}
                      >
                        {item.label}
                      </Link>
                    )
                  })}
                </div>

                <button
                  ref={infoToggleRef}
                  className={styles.navInfoButton}
                  type="button"
                  onClick={() => {
                    setPanel("info")
                  }}
                >
                  <span aria-hidden="true">i</span>
                  <span className={styles.srOnly}>Info</span>
                </button>
              </div>

              <div className={styles.drawerLinks}>
                {isDash ? (
                  <>
                    <a
                      href={siteHref("/things", hostname)}
                      className={styles.caps}
                      onClick={closeDrawer}
                    >
                      Curated Consumerism
                    </a>
                    <a
                      href={siteHref("/support", hostname)}
                      className={styles.caps}
                      onClick={closeDrawer}
                    >
                      Support
                    </a>
                    <a
                      href={siteHref("/noise", hostname)}
                      className={styles.caps}
                      onClick={closeDrawer}
                    >
                      Noise
                    </a>
                    <a
                      href={siteHref("/pod", hostname)}
                      className={styles.caps}
                      onClick={closeDrawer}
                    >
                      Pod
                    </a>
                    <a
                      href={siteHref("/legal", hostname)}
                      className={styles.caps}
                      onClick={closeDrawer}
                    >
                      Legal
                    </a>
                  </>
                ) : (
                  <>
                    <Link
                      href="/places"
                      prefetch={false}
                      className={styles.caps}
                      onClick={closeDrawer}
                    >
                      Places
                    </Link>
                    <Link
                      href="/noise"
                      prefetch={false}
                      className={styles.caps}
                      onClick={closeDrawer}
                    >
                      Noise
                    </Link>
                    <Link
                      href="/pod"
                      prefetch={false}
                      className={styles.caps}
                      onClick={closeDrawer}
                    >
                      Pod
                    </Link>
                    <Link
                      href="/legal"
                      prefetch={false}
                      className={styles.caps}
                      onClick={closeDrawer}
                    >
                      Legal
                    </Link>
                    <Link
                      href="/support"
                      prefetch={false}
                      className={styles.caps}
                      onClick={closeDrawer}
                    >
                      Support
                    </Link>
                  </>
                )}
              </div>

              <div className={styles.drawerAuth}>
                {signedIn ? (
                  <>
                    {!isDash && (
                      <a
                        href={siteHref("/account", hostname)}
                        className={styles.caps}
                        onClick={closeDrawer}
                      >
                        Dashboard
                      </a>
                    )}
                    <button
                      type="button"
                      className={cn(styles.drawerAuthPrimary, styles.caps)}
                      onClick={() => {
                        void handleSignOut()
                      }}
                      disabled={signingOut}
                      aria-busy={signingOut || undefined}
                    >
                      Sign out
                    </button>
                    {signOutError && (
                      <p className={styles.drawerSignoutError} role="alert">
                        Signing out failed. Try again.
                      </p>
                    )}
                  </>
                ) : (
                  <LazyAuthControls
                    isDash={isDash}
                    hostname={hostname}
                    onNavigate={closeDrawer}
                  />
                )}
              </div>

              <footer className={styles.drawerFooter}>
                {isDash ? (
                  <>
                    <a
                      href={siteHref("/who", hostname)}
                      className={styles.caps}
                      onClick={closeDrawer}
                    >
                      Who
                    </a>
                    <a
                      href={siteHref("/", hostname)}
                      className={styles.drawerStar}
                      aria-label="acw home"
                      onClick={closeDrawer}
                    >
                      <StarIcon />
                    </a>
                    <a
                      href={siteHref("/credits", hostname)}
                      className={styles.caps}
                      onClick={closeDrawer}
                    >
                      Credits
                    </a>
                  </>
                ) : (
                  <>
                    <Link
                      href="/who"
                      prefetch={false}
                      className={styles.caps}
                      onClick={closeDrawer}
                    >
                      Who
                    </Link>
                    <Link
                      href="/"
                      prefetch={false}
                      className={styles.drawerStar}
                      aria-label="acw home"
                      onClick={closeDrawer}
                    >
                      <StarIcon />
                    </Link>
                    <Link
                      href="/credits"
                      prefetch={false}
                      className={styles.caps}
                      onClick={closeDrawer}
                    >
                      Credits
                    </Link>
                  </>
                )}
              </footer>
            </nav>

            <aside
              className={styles.infoPane}
              aria-label="Info"
              inert={panel !== "info"}
            >
              <header className={cn(styles.infoHeader, styles.caps)}>
                <span>( i )</span>
                <span>Info</span>
                <button
                  ref={infoCloseRef}
                  className={styles.infoClose}
                  type="button"
                  onClick={() => {
                    setPanel("menu")
                  }}
                >
                  <CloseIcon />
                  <span className={styles.srOnly}>Close info</span>
                </button>
              </header>
              <div className={styles.infoContent}>
                <div className={styles.infoHeading}>acw</div>
                <p className={styles.infoText}>
                  i used to have more here, then my agent told me i was doing to
                  much and i deleted it
                </p>
                <p className={styles.infoText}>
                  <a href={siteHref("/who", hostname)} onClick={closeDrawer}>
                    Who is ACW
                  </a>
                </p>
              </div>
            </aside>
          </>
        )}
      </dialog>
    </div>
  )
}
