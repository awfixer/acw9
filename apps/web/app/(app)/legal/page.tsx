import type { Metadata } from "next"
import Link from "next/link"

import { LEGAL_LAST_UPDATED, PRIVACY_EMAIL } from "@/lib/legal"

import styles from "./legal.module.css"

export const metadata: Metadata = {
  title: "Legal — acw",
  description:
    "Legal documents for acw, including the privacy policy for acw.rest.",
}

export default function LegalPage() {
  return (
    <div className={styles.page}>
      <div className={styles.landing}>
        <header>
          <p className={styles.kicker}>acw / legal</p>
          <h1 className={styles.display}>Legal</h1>
          <p className={styles.lede}>
            One policy, written plainly: what this site collects, who else is
            involved, and how to reach us.
          </p>
        </header>

        <section className={styles.index} aria-labelledby="legal-documents">
          <div className={styles.indexHeader}>
            <h2 id="legal-documents" className={styles.indexHeading}>
              Documents
            </h2>
            <span className={styles.indexCount}>1 published</span>
          </div>
          <Link
            href="/legal/privacy"
            prefetch={false}
            className={styles.document}
          >
            <h3 className={styles.docTitle}>Privacy Policy</h3>
            <span className={styles.docArrow} aria-hidden="true">
              →
            </span>
            <span className={styles.docSummary}>
              What we collect, why we collect it, who processes it, and the
              choices you have.
            </span>
            <span className={styles.docMeta}>
              Last updated {LEGAL_LAST_UPDATED}
            </span>
          </Link>
        </section>

        <footer className={styles.landingFooter}>
          <p>Questions about these documents?</p>
          <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>
        </footer>
      </div>
    </div>
  )
}
