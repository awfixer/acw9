import type { Metadata } from "next"
import Link from "next/link"

import styles from "./build.module.css"
import { BUILD_GITHUB_URL, BUILD_PLANS } from "./_components/build-data"
import { ExternalIcon } from "./_components/build-icons"
import {
  DesktopMock,
  LogoMark,
  MobileMock,
  PROVIDERS,
  SdkMock,
  TerminalMock,
  TOOLS,
} from "./_components/home-mocks"
import home from "./home.module.css"

export const metadata: Metadata = {
  title: "Build — the last coding agent you will ever need",
  description:
    "Build is the last coding agent you will ever need. Literally. It can never be replaced.",
}

const FEATURES = [
  {
    title: "Any model",
    href: "/build/models",
    body: "Hundreds of providers, local models included. Bring the ones you already pay for.",
  },
  {
    title: "Any device",
    href: "/build/docs",
    body: "Desktop, terminal, mobile and SDK — the same agent everywhere you work.",
  },
  {
    title: "Multi-session",
    href: "/build/docs",
    body: "Run several agents side by side on the same project.",
  },
  {
    title: "Plugins",
    href: "/build/docs",
    body: "Hook into events and extend Build with your own logic.",
  },
  {
    title: "MCP servers",
    href: "/build/docs",
    body: "Connect local and remote MCP servers and hand agents new tools.",
  },
  {
    title: "Custom agents",
    href: "/build/docs",
    body: "Specialised agents with their own prompts, models and tools.",
  },
  {
    title: "Agent skills",
    href: "/build/docs",
    body: "Teach repeatable workflows with SKILL.md files.",
  },
  {
    title: "Custom commands",
    href: "/build/docs",
    body: "Turn repeated tasks into slash commands you can call anytime.",
  },
  {
    title: "Permissions",
    href: "/build/docs",
    body: "Choose what runs on its own and what waits for your say-so.",
  },
  {
    title: "Undo and redo",
    href: "/build/docs",
    body: "Roll back changes to your files and conversation with /undo.",
  },
] as const

const PRODUCTS = [
  {
    title: "Desktop",
    description:
      "Tabs, diffs, a built-in browser and extensions. Native on macOS, Windows and Linux.",
    action: "Get Build",
    href: BUILD_GITHUB_URL,
    external: true,
    mock: <DesktopMock />,
  },
  {
    title: "Terminal",
    description:
      "A fast terminal UI that works in any shell, editor or remote server.",
    action: "Ask Build",
    href: "/build/docs",
    external: false,
    mock: <TerminalMock />,
  },
  {
    title: "Mobile",
    description:
      "Start, steer and approve sessions from your phone, wherever you are.",
    action: "See plans",
    href: "/build/plans",
    external: false,
    mock: <MobileMock />,
  },
  {
    title: "SDK",
    description: "Drive Build from your own scripts, CI jobs and tools.",
    action: "Read docs",
    href: "/build/docs",
    external: false,
    mock: <SdkMock />,
  },
] as const

const FEATURED_PROVIDERS = PROVIDERS.slice(0, 6)

export default function BuildPage() {
  const basePlan = BUILD_PLANS[0] ?? { name: "Base", price: 25 }

  return (
    <div className={home.page}>
      <section className={home.hero} aria-labelledby="build-hero-title">
        <h1 id="build-hero-title" className={home.heroTitle}>
          The last coding agent
        </h1>
        <p className={home.heroText}>
          <span>Literally. It can never be replaced.</span>{" "}
          <span>
            Bring the models you already use, or pick a plan — Build works on
            your machine, in your terminal, on your phone and inside your own
            code.
          </span>
        </p>
      </section>

      <section className={home.products} aria-labelledby="build-products-title">
        <h2 id="build-products-title" className={styles.srOnly}>
          Products
        </h2>
        <div className={home.productsTrack}>
          {PRODUCTS.map((product) => (
            <article key={product.title} className={home.card}>
              <div className={home.cardMedia}>{product.mock}</div>
              <div className={home.cardInfo}>
                <h3 className={home.cardTitle}>{product.title}</h3>
                <p className={home.cardDesc}>{product.description}</p>
                {product.external ? (
                  <a
                    className={styles.button}
                    href={product.href}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {product.action}
                    <ExternalIcon className={styles.buttonIcon} />
                    <span className={styles.srOnly}> (opens in a new tab)</span>
                  </a>
                ) : (
                  <Link
                    className={styles.button}
                    href={product.href}
                    prefetch={false}
                  >
                    {product.action}
                  </Link>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className={home.logoWall} aria-label="Models Build works with">
        <p className={home.logoLabel} aria-hidden="true">
          Works with <span className={home.logoNumber}>200+</span> models
        </p>
        <div className={home.logoList} aria-hidden="true">
          {FEATURED_PROVIDERS.map((provider) => (
            <span key={provider.id} className={home.logoSlot}>
              <LogoMark
                kind="providers"
                id={provider.id}
                className={home.logoMark}
              />
            </span>
          ))}
        </div>
      </section>

      <section className={`${styles.block} ${home.what}`}>
        <h2 className={styles.blockLabel}>What is Build?</h2>
        <div className={styles.blockBody}>
          <p className={styles.blockLead}>
            <span>
              Build is the last coding agent you will ever need. Use it on your
              desktop, in your terminal, on your phone, or from your own code
              with the SDK.
            </span>{" "}
            <Link href="/build/docs" prefetch={false}>
              Read the docs
            </Link>
            .
          </p>

          <ul className={home.featuresDesktop}>
            {FEATURES.map((feature) => (
              <li key={feature.title} className={home.featureItem}>
                <Link
                  className={home.featureLink}
                  href={feature.href}
                  prefetch={false}
                >
                  <strong className={home.featureTitle}>
                    <span>{feature.title}</span>
                    <ExternalIcon className={home.featureIcon} />
                  </strong>
                  <span className={home.featureDesc}>{feature.body}</span>
                </Link>
              </li>
            ))}
          </ul>

          <ul className={home.featuresMobile}>
            {FEATURES.map((feature) => (
              <li key={feature.title}>
                <details className={home.featureDetails}>
                  <summary className={home.featureSummary}>
                    <span>{feature.title}</span>
                    <span className={home.featurePlus} aria-hidden="true">
                      +
                    </span>
                  </summary>
                  <p className={home.featureBody}>{feature.body}</p>
                </details>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className={styles.block}>
        <h2 className={styles.blockLabel}>Get started</h2>
        <div className={styles.blockBody}>
          <p className={styles.blockLead}>
            <span>The easiest way to start is to </span>
            <a href={BUILD_GITHUB_URL} target="_blank" rel="noreferrer">
              grab Build from GitHub
            </a>
            <span>
              {" "}
              and point it at a model. No account needed. For more, bring your
              own subscription or pick a plan from{" "}
            </span>
            <strong>${basePlan.price}/month</strong>.
          </p>

          <ol className={home.steps}>
            <li className={home.step}>
              <span className={home.stepNumber}>01</span>
              <div className={home.stepContent}>
                <h3 className={home.stepTitle}>Get Build</h3>
                <p className={home.stepDesc}>
                  Desktop, terminal, mobile or SDK.
                </p>
              </div>
              <a
                className={home.stepAction}
                href={BUILD_GITHUB_URL}
                target="_blank"
                rel="noreferrer"
              >
                GitHub
                <ExternalIcon className={styles.buttonIcon} />
                <span className={styles.srOnly}> (opens in a new tab)</span>
              </a>
            </li>
            <li className={home.step}>
              <span className={home.stepNumber}>02</span>
              <div className={home.stepContent}>
                <h3 className={home.stepTitle}>Pick a model</h3>
                <p className={home.stepDesc}>
                  Use the models you already pay for, or start with what&apos;s
                  available.
                </p>
              </div>
              <Link
                className={home.stepAction}
                href="/build/models"
                prefetch={false}
              >
                Models
              </Link>
            </li>
            <li className={home.step}>
              <span className={home.stepNumber}>03</span>
              <div className={home.stepContent}>
                <h3 className={home.stepTitle}>Choose a plan</h3>
                <p className={home.stepDesc}>
                  Bring your own subscription, or use Build from $
                  {basePlan.price}/month.
                </p>
              </div>
              <Link
                className={home.stepAction}
                href="/build/plans"
                prefetch={false}
              >
                See plans
              </Link>
            </li>
          </ol>
        </div>
      </section>

      <section className={styles.block}>
        <h2 className={styles.blockLabel}>Bring your own subscription</h2>
        <div className={styles.blockBody}>
          <p className={styles.blockLead}>
            <span>Use the subscriptions you already have.</span>{" "}
            <span>
              Log in with ChatGPT Plus or Pro or GitHub Copilot. Or use a{" "}
              <Link href="/build/plans" prefetch={false}>
                Build subscription
              </Link>
              .
            </span>
          </p>
          <ul
            className={home.toolsGrid}
            aria-label="Model providers available in Build"
          >
            {PROVIDERS.map((provider) => (
              <li key={provider.id} className={home.tile}>
                <LogoMark
                  kind="providers"
                  id={provider.id}
                  className={home.providerMark}
                />
                <span className={styles.srOnly}>{provider.name}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className={styles.block}>
        <h2 className={styles.blockLabel}>Bring your own tools</h2>
        <div className={styles.blockBody}>
          <p className={styles.blockLead}>
            Connect the services you already use with{" "}
            <Link href="/build/docs" prefetch={false}>
              MCP servers
            </Link>
            , hook into Build with{" "}
            <Link href="/build/docs" prefetch={false}>
              plugins
            </Link>
            , and teach agents your workflows with{" "}
            <Link href="/build/docs" prefetch={false}>
              skills
            </Link>
            .
          </p>
          <ul
            className={`${home.toolsGrid} ${home.toolsGridTools}`}
            aria-label="Services with MCP servers"
          >
            {TOOLS.map((tool) => (
              <li key={tool.id} className={home.tile}>
                <LogoMark kind="tools" id={tool.id} className={home.toolMark} />
                <span className={styles.srOnly}>{tool.name}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className={styles.block}>
        <h2 className={styles.blockLabel}>Built in the open</h2>
        <div className={styles.blockBody}>
          <p className={styles.blockLead}>
            Build is proprietary software — not pretending to be anything else.
            The repo is public, the commits are real, and the people are arguing
            about it in the open.
          </p>

          <dl className={home.stats}>
            <div>
              <dt>GitHub stars</dt>
              <dd>0</dd>
            </div>
            <div>
              <dt>Contributors</dt>
              <dd>1</dd>
            </div>
            <div>
              <dt>Commits</dt>
              <dd>2</dd>
            </div>
          </dl>

          <div className={home.ossProof}>
            <h3 className={styles.srOnly}>Build contributors</h3>
            <ul
              className={home.people}
              aria-label="Build contributors"
              translate="no"
            >
              <li>
                <a
                  href={`${BUILD_GITHUB_URL}/commits?author=awfixer`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="awfixer's commits to Build (opens in a new tab)"
                >
                  <span className={home.avatar} aria-hidden="true" />
                </a>
              </li>
            </ul>
            <p className={home.licenseLine}>
              <a
                href={`${BUILD_GITHUB_URL}/blob/main/LICENSE.md`}
                target="_blank"
                rel="noreferrer"
              >
                Proprietary licensed
              </a>
              . Built in the open by{" "}
              <a
                href="https://github.com/awfixer"
                target="_blank"
                rel="noreferrer"
              >
                awfixer
              </a>{" "}
              and{" "}
              <a
                href={`${BUILD_GITHUB_URL}/graphs/contributors`}
                target="_blank"
                rel="noreferrer"
              >
                1 contributor
              </a>
              .
            </p>
          </div>

          <div className={home.actionRow}>
            <a
              className={styles.button}
              href={BUILD_GITHUB_URL}
              target="_blank"
              rel="noreferrer"
            >
              <StarIcon />
              Star on GitHub <span className={home.starCount}>0</span>
              <span className={styles.srOnly}> (opens in a new tab)</span>
            </a>
            <a
              className={styles.buttonSecondary}
              href={BUILD_GITHUB_URL}
              target="_blank"
              rel="noreferrer"
            >
              Contribute
              <ExternalIcon className={styles.buttonIcon} />
              <span className={styles.srOnly}> (opens in a new tab)</span>
            </a>
          </div>
        </div>
      </section>

      <section className={home.console}>
        <div className={home.consolePanel}>
          <div className={home.consoleContent}>
            <p className={home.consoleEyebrow}>BUILD</p>
            <h2 className={home.consoleTitle}>
              Everything you need
              <br />
              to build
            </h2>
            <p className={home.consoleDesc}>
              Frontier and open-weight models, simple monthly plans, and one
              agent that refuses to be replaced. Pick a plan and get weird with
              it.
            </p>
            <Link
              className={styles.button}
              href="/build/plans"
              prefetch={false}
            >
              See plans
            </Link>
          </div>
        </div>
      </section>
    </div>
  )
}

function StarIcon() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M6 0.8l1.6 3.5 3.8.5-2.8 2.7.7 3.8L6 9.4 2.7 11.3l.7-3.8L.6 4.8l3.8-.5L6 .8z" />
    </svg>
  )
}
