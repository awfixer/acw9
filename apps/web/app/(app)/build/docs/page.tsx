import type { Metadata } from "next"
import Link from "next/link"

import styles from "../build.module.css"
import { BUILD_GITHUB_URL } from "../_components/build-data"
import { ExternalIcon } from "../_components/build-icons"

export const metadata: Metadata = {
  title: "Docs — Build",
  description: "All Build docs ship compiled into Build. Just ask Build.",
}

export default function BuildDocsPage() {
  return (
    <div className={styles.subpage}>
      <h1 className={styles.pageTitle}>Docs</h1>
      <div className={styles.notice}>
        <p className={styles.noticeText}>
          all build docs ship compiled into build, just ask build
        </p>
      </div>
      <div className={styles.subpageActions}>
        <a
          className={styles.buttonSecondary}
          href={BUILD_GITHUB_URL}
          target="_blank"
          rel="noreferrer"
        >
          GitHub
          <ExternalIcon className={styles.buttonIcon} />
          <span className={styles.srOnly}> (opens in a new tab)</span>
        </a>
        <Link className={styles.button} href="/build" prefetch={false}>
          Back to Build
        </Link>
      </div>
    </div>
  )
}
