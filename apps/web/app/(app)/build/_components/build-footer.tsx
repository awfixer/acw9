import Link from "next/link"

import styles from "../build.module.css"
import { BUILD_GITHUB_URL } from "./build-data"
import { ExternalIcon } from "./build-icons"
import { ThemeCycle } from "./theme-cycle"
import { Wordmark } from "./wordmark"

function Bracket() {
  return (
    <span className={styles.footerBracket} aria-hidden="true">
      <span className={styles.footerBracketFill} />
    </span>
  )
}

function Chevron() {
  return (
    <svg
      className={styles.chevron}
      width="10"
      height="10"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden="true"
    >
      <path d="M3 4.5L6 7.5L9 4.5" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  )
}

function DocsIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M2.5 3.5C2.5 3.5 4.5 3 8 4.5C11.5 3 13.5 3.5 13.5 3.5V12.5C13.5 12.5 11.5 12 8 13.5C4.5 12 2.5 12.5 2.5 12.5V3.5Z"
        stroke="currentColor"
      />
      <path d="M8 4.5V13.5" stroke="currentColor" />
    </svg>
  )
}

function StatusBars() {
  return (
    <span className={styles.statusBars} aria-hidden="true">
      <span />
      <span data-dim="" />
      <span data-dim="" />
      <span data-dim="" />
      <span />
    </span>
  )
}

export function BuildFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.footerSecondary}>
        <nav aria-label="Secondary">
          <ul className={styles.footerLinks}>
            <li>
              <a
                className={styles.footerLink}
                href={BUILD_GITHUB_URL}
                target="_blank"
                rel="noreferrer"
              >
                <Bracket />
                Community
                <ExternalIcon className={styles.linkExternal} />
                <span className={styles.srOnly}> (opens in a new tab)</span>
              </a>
            </li>
            <li>
              <span className={styles.footerPlaceholder}>
                <Bracket />
                Changelog
              </span>
            </li>
            <li>
              <span className={styles.footerPlaceholder}>
                <Bracket />
                Press
              </span>
            </li>
            <li>
              <span className={styles.footerPlaceholder}>
                <Bracket />
                Brand
              </span>
            </li>
            <li>
              <Link
                className={styles.footerLink}
                href="/legal"
                prefetch={false}
              >
                <Bracket />
                Legal
              </Link>
            </li>
            <li>
              <span className={styles.footerLanguage}>
                <Bracket />
                English
                <Chevron />
              </span>
            </li>
            <li>
              <span
                className={styles.footerStatus}
                title="All systems operational"
              >
                <Bracket />
                <StatusBars />
                <span>Normal</span>
              </span>
            </li>
          </ul>
        </nav>

        <div className={styles.controlGroup}>
          <ThemeCycle />
          <Link
            className={styles.controlLink}
            href="/build/docs"
            prefetch={false}
            aria-label="Build docs"
          >
            <DocsIcon />
          </Link>
        </div>

        <p className={styles.copyright}>
          <bdi>
            ©2027{" "}
            <Link href="/" prefetch={false}>
              acw
            </Link>
          </bdi>
        </p>
      </div>

      <div className={styles.footerMain}>
        <Wordmark />
      </div>
    </footer>
  )
}
