import type { ReactNode } from "react"

import styles from "../build.module.css"
import { BuildFooter } from "./build-footer"
import { BuildNav } from "./build-nav"

export function BuildShell({ children }: { children: ReactNode }) {
  return (
    <div className={styles.shell}>
      <BuildNav />
      <div className={styles.content}>{children}</div>
      <BuildFooter />
    </div>
  )
}
