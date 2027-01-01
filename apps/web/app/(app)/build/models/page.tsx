import type { Metadata } from "next"
import Link from "next/link"

import styles from "../build.module.css"

export const metadata: Metadata = {
  title: "Models — Build",
  description:
    "The model list for Build is on its way. In the meantime, all Build docs ship compiled into Build.",
}

export default function BuildModelsPage() {
  return (
    <div className={styles.subpage}>
      <h1 className={styles.pageTitle}>Models</h1>
      <p className={styles.pageLead}>
        The full model list is on its way. Build already speaks to the providers
        you bring — in the meantime, all of the docs ship compiled into Build,
        so just ask.
      </p>
      <div className={styles.subpageActions}>
        <Link className={styles.button} href="/build/docs" prefetch={false}>
          Read docs
        </Link>
        <Link
          className={styles.buttonSecondary}
          href="/build/plans"
          prefetch={false}
        >
          See plans
        </Link>
      </div>
    </div>
  )
}
