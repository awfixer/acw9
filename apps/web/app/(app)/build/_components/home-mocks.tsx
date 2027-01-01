import type { CSSProperties } from "react"

import styles from "../home.module.css"

const PIXEL_GLYPHS = [
  {
    label: "b",
    path: "M0 6H24V36H0Z M6 12H18V18H6Z M6 24H18V30H6Z",
  },
  {
    label: "u",
    path: "M0 6H6V30H18V6H24V36H0Z",
  },
  {
    label: "i",
    path: "M0 6H24V12H15V30H24V36H0V30H9V12H0Z",
  },
  {
    label: "l",
    path: "M0 6H6V30H24V36H0Z",
  },
  {
    label: "d",
    path: "M0 6H24V36H0Z M6 12H18V30H6Z",
  },
] as const

function PixelWord() {
  return (
    <svg
      className={styles.pixelWord}
      viewBox="0 0 144 42"
      fill="none"
      aria-hidden="true"
    >
      {PIXEL_GLYPHS.map((glyph, index) => (
        <path
          key={glyph.label}
          d={glyph.path}
          transform={`translate(${index * 30} 0)`}
          fill="currentColor"
          fillRule="evenodd"
        />
      ))}
    </svg>
  )
}

export function DesktopMock() {
  return (
    <div className={styles.mockDesktop} aria-hidden="true">
      <PixelWord />
      <div className={styles.promptBox}>
        <div className={styles.promptLine}>
          Ask anything, / for commands, @ for context...
        </div>
        <div className={styles.promptMeta}>
          <span>+</span>
          <span>Build model</span>
          <span className={styles.promptSend}>↑</span>
        </div>
      </div>
      <div className={styles.promptTabs}>
        <span>your-project / Local</span>
        <span>main</span>
      </div>
    </div>
  )
}

export function TerminalMock() {
  return (
    <div className={styles.mockTerminal} aria-hidden="true">
      <div className={styles.terminalBlock}>
        <div className={styles.terminalCursor} />
        <span className={styles.terminalBar} />
        <div className={styles.terminalLine}>
          <span className={styles.codeBlue}>Build</span>
          <span className={styles.codeDim}> · </span>
          <span className={styles.codeText}>your model</span>
        </div>
      </div>
      <div className={styles.terminalStatus}>
        <span className={styles.terminalDots}>·········</span>
        <span className={styles.codeText}>esc</span>
        <span className={styles.codeDim}>interrupt</span>
      </div>
    </div>
  )
}

export function MobileMock() {
  return (
    <div className={styles.mockMobile} aria-hidden="true">
      <div className={styles.mockOrb} />
    </div>
  )
}

export function SdkMock() {
  return (
    <div className={styles.mockSdk} aria-hidden="true">
      <pre>
        <code>
          <span className={styles.codePurple}>import</span>{" "}
          <span className={styles.codeText}>{"{ Build }"}</span>{" "}
          <span className={styles.codePurple}>from</span>{" "}
          <span className={styles.codeGreen}>&quot;@build/sdk&quot;</span>
          {"\n\n"}
          <span className={styles.codePurple}>const</span>{" "}
          <span className={styles.codeText}>build</span>{" "}
          <span className={styles.codePurple}>=</span>{" "}
          <span className={styles.codePurple}>await</span>{" "}
          <span className={styles.codeBlue}>Build</span>
          <span className={styles.codeText}>()</span>
          {"\n"}
          <span className={styles.codePurple}>await</span>{" "}
          <span className={styles.codeText}>build.</span>
          <span className={styles.codeBlue}>run</span>
          <span className={styles.codeText}>(&quot;ship it&quot;)</span>
        </code>
      </pre>
    </div>
  )
}

export const PROVIDERS = [
  { id: "openai", name: "OpenAI" },
  { id: "google", name: "Google" },
  { id: "xai", name: "xAI" },
  { id: "deepseek", name: "DeepSeek" },
  { id: "moonshotai", name: "Moonshot AI" },
  { id: "alibaba", name: "Alibaba" },
  { id: "zai", name: "Z.ai" },
  { id: "minimax", name: "MiniMax" },
  { id: "mistral", name: "Mistral" },
  { id: "xiaomi", name: "Xiaomi" },
  { id: "meta", name: "Meta" },
] as const

export const TOOLS = [
  { id: "github", name: "GitHub" },
  { id: "linear", name: "Linear" },
  { id: "figma", name: "Figma" },
  { id: "sentry", name: "Sentry" },
  { id: "notion", name: "Notion" },
  { id: "slack", name: "Slack" },
  { id: "supabase", name: "Supabase" },
  { id: "stripe", name: "Stripe" },
] as const

export function LogoMark({
  kind,
  id,
  className,
}: {
  kind: "providers" | "tools"
  id: string
  className?: string
}) {
  const style = {
    maskImage: `url(/build/${kind}/${id}.svg)`,
    WebkitMaskImage: `url(/build/${kind}/${id}.svg)`,
  } satisfies CSSProperties
  return <span className={className} style={style} aria-hidden="true" />
}
