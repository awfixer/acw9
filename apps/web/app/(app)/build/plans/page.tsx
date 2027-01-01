import type { Metadata } from "next"

import styles from "../build.module.css"
import { BUILD_PLANS } from "../_components/build-data"

export const metadata: Metadata = {
  title: "Plans — Build",
  description:
    "Build plans: Base, Pro, Ultra and Max, from $25 to $500 a month.",
}

export default function BuildPlansPage() {
  return (
    <div className={styles.subpage}>
      <h1 className={styles.pageTitle}>Plans</h1>
      <ul className={styles.plans}>
        {BUILD_PLANS.map((plan) => (
          <li key={plan.name} className={styles.plan}>
            <span className={styles.planName}>{plan.name}</span>
            <span className={styles.planPrice}>
              <span>${plan.price}</span>
              <span className={styles.planPeriod}>/month</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}
