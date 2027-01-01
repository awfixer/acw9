import type { Metadata } from "next"
import Link from "next/link"

import styles from "../build.module.css"

export const metadata: Metadata = {
  title: "Enterprise — Build",
  description:
    "Enterprise is not offered yet, but we are interested in what you want us to support.",
}

export default function BuildEnterprisePage() {
  return (
    <div className={styles.subpage}>
      <h1 className={styles.pageTitle}>Enterprise</h1>
      <p className={styles.pageLead}>
        Enterprise isn&apos;t offered yet, but we&apos;re interested in what you
        want us to support. Tell us what your team needs and we&apos;ll build
        toward it.
      </p>
      <div className={styles.subpageActions}>
        <Link className={styles.button} href="/support" prefetch={false}>
          Tell us what you need
        </Link>
      </div>
    </div>
  )
}
