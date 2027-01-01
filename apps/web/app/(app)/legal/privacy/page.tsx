import type { Metadata } from "next"
import Link from "next/link"
import type { ReactNode } from "react"

import { cn } from "@workspace/ui/lib/utils"

import {
  GRAFANA_SUBPROCESSORS,
  GRAFANA_SUBPROCESSORS_NOTE,
  GRAFANA_SUBPROCESSORS_URL,
  LEGAL_LAST_UPDATED,
  LEGAL_LAST_UPDATED_ISO,
  PRIVACY_EMAIL,
  SERVICE_PROVIDER_KIND_LABELS,
  SERVICE_PROVIDERS,
  WEBSITE_STACK,
  type ServiceProvider,
} from "@/lib/legal"

import styles from "../legal.module.css"

export const metadata: Metadata = {
  title: "Privacy Policy — acw",
  description:
    "How acw handles information on acw.rest: what we collect, cookies, service providers, subprocessors, Grafana Labs, and your privacy rights.",
}

const SECTIONS = [
  { id: "who-we-are", label: "Who we are" },
  { id: "information-we-collect", label: "Information we collect" },
  { id: "how-we-use-information", label: "How we use information" },
  { id: "cookies-and-storage", label: "Cookies and storage" },
  { id: "subprocessors-and-technology", label: "Subprocessors and technology" },
  { id: "grafana-subprocessors", label: "Grafana Labs’ subprocessors" },
  { id: "retention", label: "How long we keep it" },
  { id: "security", label: "Security" },
  { id: "your-rights", label: "Your privacy rights" },
  { id: "international-transfers", label: "International transfers" },
  { id: "childrens-privacy", label: "Children’s privacy" },
  { id: "changes", label: "Changes to this policy" },
] as const

function sectionNumber(index: number): string {
  return String(index + 1).padStart(2, "0")
}

function TocLinks() {
  return (
    <ol className={styles.tocList}>
      {SECTIONS.map((section, index) => (
        <li key={section.id}>
          <a href={`#${section.id}`} className={styles.tocLink}>
            <span className={styles.tocNumber} aria-hidden="true">
              {sectionNumber(index)}
            </span>
            <span>{section.label}</span>
          </a>
        </li>
      ))}
    </ol>
  )
}

function Section({
  id,
  index,
  title,
  children,
}: {
  id: string
  index: number
  title: string
  children: ReactNode
}) {
  const headingId = `${id}-title`
  return (
    <section id={id} aria-labelledby={headingId} className={styles.section}>
      <span className={styles.sectionKicker} aria-hidden="true">
        {sectionNumber(index)}
      </span>
      <h2 id={headingId} className={styles.sectionTitle}>
        {title}
      </h2>
      <div className={styles.sectionBody}>{children}</div>
    </section>
  )
}

function ProviderCard({ provider }: { provider: ServiceProvider }) {
  const headingId = `provider-${provider.id}`
  return (
    <li className={styles.provider}>
      <article aria-labelledby={headingId}>
        <div className={styles.providerHeader}>
          <h3 id={headingId} className={styles.providerName}>
            {provider.name}
          </h3>
          <span
            className={cn(
              styles.badge,
              provider.kind === "subprocessor" && styles.badgeSubprocessor,
            )}
          >
            {SERVICE_PROVIDER_KIND_LABELS[provider.kind]}
          </span>
        </div>
        <dl className={styles.providerDetails}>
          <div className={styles.providerRow}>
            <dt>What it does</dt>
            <dd>{provider.role}</dd>
          </div>
          <div className={styles.providerRow}>
            <dt>Data involved</dt>
            <dd>{provider.data}</dd>
          </div>
          <div className={styles.providerRow}>
            <dt>Location</dt>
            <dd>{provider.location}</dd>
          </div>
        </dl>
      </article>
    </li>
  )
}

export default function PrivacyPage() {
  return (
    <div className={styles.page}>
      <div className={styles.documentShell}>
        <header className={styles.header}>
          <Link href="/legal" prefetch={false} className={styles.backLink}>
            <span aria-hidden="true">←&nbsp;</span> Legal
          </Link>
          <p className={styles.kicker}>acw / legal / privacy</p>
          <h1 className={styles.title}>Privacy Policy</h1>
          <p className={styles.headerLede}>
            acw is a small personal site and set of tools run by one person.
            This policy explains what information the website collects, why, who
            else processes it, and what you can do about it.
          </p>
          <dl className={styles.meta}>
            <div>
              <dt>Last updated</dt>
              <dd>
                <time dateTime={LEGAL_LAST_UPDATED_ISO}>
                  {LEGAL_LAST_UPDATED}
                </time>
              </dd>
            </div>
            <div>
              <dt>Applies to</dt>
              <dd>acw.rest and its website features</dd>
            </div>
            <div>
              <dt>Contact</dt>
              <dd>
                <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>
              </dd>
            </div>
          </dl>
        </header>

        <details className={styles.mobileToc}>
          <summary>Contents</summary>
          <nav aria-label="On this page (mobile)">
            <TocLinks />
          </nav>
        </details>

        <div className={styles.docGrid}>
          <aside className={styles.toc}>
            <nav aria-label="On this page">
              <p className={styles.tocHeading}>On this page</p>
              <TocLinks />
            </nav>
          </aside>

          <article className={styles.prose}>
            <Section id="who-we-are" index={0} title="Who we are">
              <p>
                acw (“we,” “us,” or “our”) operates <strong>acw.rest</strong>{" "}
                and its subdomains. This Privacy Policy applies to the website
                at acw.rest and the features it offers, including the sign-in,
                account, organization, waitlist, API-key, OAuth consent, and
                support pages (together, the “website”). It does not apply to
                third-party websites or services that we do not control.
              </p>
              <p>
                For privacy questions or requests, email{" "}
                <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>.
              </p>
            </Section>

            <Section
              id="information-we-collect"
              index={1}
              title="Information we collect"
            >
              <h3>Information you provide</h3>
              <ul>
                <li>
                  <strong>Support requests.</strong> When you use the support
                  form, we collect the topic you choose, your email address, and
                  your message. We also receive an idempotency key generated by
                  your browser and the request metadata described below.
                </li>
                <li>
                  <strong>Account information.</strong> If you sign in, create
                  an account, join an organization, join a waitlist, create an
                  API key, or authorize the acw CLI through OAuth, Clerk handles
                  your sign-in credentials and makes the account details needed
                  to operate those features available, such as your name, email
                  address, profile image, organization membership, and account
                  identifiers.
                </li>
                <li>
                  <strong>Communications.</strong> If you email us, we receive
                  your email address, the contents of your message, and any
                  attachments you send.
                </li>
              </ul>
              <h3>Information collected automatically</h3>
              <ul>
                <li>
                  <strong>Device and request information.</strong> Our hosting
                  and security providers receive your IP address, request
                  headers, timestamps, browser and operating-system details, the
                  referring page, and the pages or features you request.
                </li>
                <li>
                  <strong>Device identification.</strong> Fingerprint may
                  collect browser and device characteristics, network
                  information such as your IP address and approximate location,
                  identifiers stored in your browser, and a visitor identifier.
                  It starts a few seconds after a page loads or sooner when you
                  interact with the page.
                </li>
                <li>
                  <strong>Usage and performance data.</strong> Vercel Web
                  Analytics and Speed Insights collect aggregated page-view and
                  performance measurements, such as the page visited, referrer,
                  device type, country, and Core Web Vitals. These are not used
                  for advertising.
                </li>
                <li>
                  <strong>Security signals.</strong> Vercel BotID, Cloudflare
                  challenge checks, and our support endpoint’s rate limiter
                  process request metadata and signals to detect automated
                  traffic and abuse.
                </li>
                <li>
                  <strong>Browser storage.</strong> Clerk, Cloudflare, and
                  Fingerprint may store cookies or similar identifiers in your
                  browser, and we store your light or dark appearance choice.
                </li>
              </ul>
              <h3>Information from providers</h3>
              <p>
                We receive account and session information from Clerk, visitor
                and event identifiers from Fingerprint, and delivery status from
                Resend. We do not currently receive website data from Grafana
                Cloud. We do not ask for or intentionally collect sensitive
                personal information such as government identifiers, health
                data, or precise geolocation. Please do not include sensitive
                information in a support message.
              </p>
            </Section>

            <Section
              id="how-we-use-information"
              index={2}
              title="How we use information"
            >
              <p>We use personal information to:</p>
              <ul>
                <li>provide, operate, and secure the website;</li>
                <li>
                  create and manage accounts, organizations, API keys,
                  waitlists, and OAuth authorizations;
                </li>
                <li>respond to support requests and communicate with you;</li>
                <li>
                  detect, prevent, and investigate abuse, fraud, spam, and
                  automated traffic;
                </li>
                <li>
                  measure site usage and performance and improve the website;
                </li>
                <li>comply with legal obligations and enforce our rights.</li>
              </ul>
              <p>
                <strong>Legal bases.</strong> Where data protection law requires
                a legal basis, we rely on: performance of a contract (providing
                the website and features you request); our legitimate interests
                (operating, securing, and improving the website and preventing
                abuse); consent (where we ask for it, which you may withdraw at
                any time); and legal obligations.
              </p>
              <p>
                <strong>No sale or advertising.</strong> We do not sell your
                personal information, and we do not use it for cross-context
                behavioral advertising.
              </p>
              <p>
                <strong>Automated checks.</strong> Fingerprint, Vercel BotID,
                Cloudflare, and our rate limiter may automatically score,
                challenge, or block requests. These checks help keep the site
                available and are not used to make decisions that produce legal
                or similarly significant effects about you. If a check blocks
                you and you think it was wrong, email us to ask for human
                review.
              </p>
            </Section>

            <Section
              id="cookies-and-storage"
              index={3}
              title="Cookies and browser storage"
            >
              <p>We use browser storage only for the following purposes:</p>
              <ul>
                <li>
                  <strong>Authentication and security.</strong> Clerk sets
                  cookies needed to sign you in and keep your session secure.
                  Cloudflare may set a challenge cookie when it needs to verify
                  a request.
                </li>
                <li>
                  <strong>Device identification.</strong> Fingerprint may store
                  identifiers in cookies or other browser storage so it can
                  recognize a browser across visits.
                </li>
                <li>
                  <strong>Preferences.</strong> We store your light or dark
                  theme choice in local storage.
                </li>
                <li>
                  <strong>Aggregated analytics.</strong> Vercel Web Analytics
                  and Speed Insights help us understand page views and
                  performance; they are not used for advertising.
                </li>
              </ul>
              <p>
                We do not use advertising cookies. You can block or delete
                cookies and site data through your browser settings, but
                blocking essential storage may prevent sign-in or other features
                from working. Because we do not sell or share personal
                information for cross-context behavioral advertising, there is
                no sale or share to opt out of; we treat Global Privacy Control
                signals as requests not to sell or share personal information.
              </p>
            </Section>

            <Section
              id="subprocessors-and-technology"
              index={4}
              title="Subprocessors and technology"
            >
              <p>
                We use third-party companies to run the website. They process
                information on our behalf under contracts that limit their use
                of it. Our infrastructure subprocessors are{" "}
                <strong>Cloudflare</strong>, <strong>Vercel</strong>,{" "}
                <strong>AWS (United States / AWS America)</strong>, and{" "}
                <strong>Fly.io</strong>. The list below covers every third-party
                service used by the website, whether it is one of those
                subprocessors or another service provider.
              </p>
              <ul className={styles.providerList}>
                {SERVICE_PROVIDERS.map((provider) => (
                  <ProviderCard key={provider.id} provider={provider} />
                ))}
              </ul>

              <h3>Open-source and build-time technology</h3>
              <p>
                The website is assembled from the following technology. These
                components run in your browser or on infrastructure we control
                and do not independently send your information to their
                maintainers:
              </p>
              <ul>
                {WEBSITE_STACK.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>

              <h3>Other disclosures</h3>
              <p>
                We may also disclose information if required by law or legal
                process; to protect our rights, users, or the public; as part of
                a merger, acquisition, or sale of assets (subject to this
                policy); or with your consent. We do not sell personal
                information.
              </p>
            </Section>

            <Section
              id="grafana-subprocessors"
              index={5}
              title="Grafana Labs and its subprocessors"
            >
              <p>
                We maintain a Grafana Cloud stack with Grafana Labs, Inc. for
                observability. As of {LEGAL_LAST_UPDATED}, the stack is not
                connected to this website and is not receiving website data. If
                we connect it, Grafana Labs may process operational
                telemetry—such as logs, metrics, traces, and diagnostic data—on
                our behalf.
              </p>
              <p>
                Grafana Labs publishes a{" "}
                <a href={GRAFANA_SUBPROCESSORS_URL} rel="noopener noreferrer">
                  List of Subprocessors
                </a>
                . As of {LEGAL_LAST_UPDATED}, that list names the entities
                below. The country and purpose columns reproduce Grafana Labs’
                descriptions. Not every entity is involved in every Grafana
                Cloud feature or for every customer; for example, Palantir
                applies only to Grafana’s Federal Cloud offering. Because we do
                not currently send website data to Grafana Cloud, these entities
                are not currently processing website data for us through
                Grafana.
              </p>
              <div className={styles.subprocessorColumns} aria-hidden="true">
                <span>Entity</span>
                <span>Country</span>
                <span>Purpose</span>
              </div>
              <ul className={styles.subprocessorList}>
                {GRAFANA_SUBPROCESSORS.map((subprocessor) => (
                  <li key={subprocessor.name} className={styles.subprocessor}>
                    <p className={styles.subprocessorName}>
                      {subprocessor.name}
                    </p>
                    <p className={styles.subprocessorCountry}>
                      <span className={styles.srOnly}>Country: </span>
                      {subprocessor.country}
                    </p>
                    <p className={styles.subprocessorPurpose}>
                      <span className={styles.srOnly}>Purpose: </span>
                      {subprocessor.purpose}
                    </p>
                  </li>
                ))}
              </ul>
              <p className={styles.footnote}>* {GRAFANA_SUBPROCESSORS_NOTE}</p>
              <p className={styles.source}>
                Source:{" "}
                <a href={GRAFANA_SUBPROCESSORS_URL} rel="noopener noreferrer">
                  Grafana Labs — List of Subprocessors
                </a>
                , accessed {LEGAL_LAST_UPDATED}. Grafana Labs controls that list
                and may update it; we will revise this section when we learn of
                changes.
              </p>
            </Section>

            <Section
              id="retention"
              index={6}
              title="How long we keep information"
            >
              <ul>
                <li>
                  <strong>Account information.</strong> Kept while your account
                  is active and for a reasonable period after it is closed, as
                  needed to comply with legal obligations, resolve disputes, and
                  prevent abuse.
                </li>
                <li>
                  <strong>Support messages.</strong> Kept while we handle your
                  request and for a reasonable period afterward for
                  recordkeeping and follow-up.
                </li>
                <li>
                  <strong>Rate-limit data.</strong> The support endpoint keeps
                  an in-memory record keyed by IP address for 10 minutes; we do
                  not write it to a database.
                </li>
                <li>
                  <strong>Logs and analytics.</strong> Kept according to the
                  retention settings of Vercel and our other providers, and only
                  as long as needed for security, performance, and aggregate
                  reporting.
                </li>
                <li>
                  <strong>Browser storage.</strong> Kept until it expires or you
                  clear it in your browser.
                </li>
                <li>
                  <strong>Grafana Cloud.</strong> No website data is currently
                  stored there.
                </li>
              </ul>
              <p>
                When information is no longer needed, we delete it or anonymize
                it.
              </p>
            </Section>

            <Section id="security" index={7} title="How we protect information">
              <p>
                We protect information with HTTPS and HSTS, strict security
                headers including a Content Security Policy, same-origin checks
                on API requests, bot detection, rate limiting, and access
                controls that keep secrets in server-side environment variables.
                No method of transmission or storage is completely secure, so we
                cannot guarantee absolute security. If you believe you found a
                security issue, email{" "}
                <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>.
              </p>
            </Section>

            <Section id="your-rights" index={8} title="Your privacy rights">
              <p>
                Depending on where you live, you may have some or all of the
                following rights:
              </p>
              <ul>
                <li>
                  <strong>EEA, UK, and Switzerland.</strong> You may request
                  access to, correction of, or deletion of your personal
                  information; restrict or object to processing; request
                  portability; withdraw consent; and lodge a complaint with your
                  local data protection authority.
                </li>
                <li>
                  <strong>California and other US states.</strong> You may
                  request to know or access, delete, or correct your personal
                  information; request a portable copy; opt out of sale,
                  sharing, or targeted advertising; limit the use of sensitive
                  personal information; and appeal a denied request. You also
                  have the right not to be discriminated against for exercising
                  these rights.
                </li>
              </ul>
              <p>
                To make a request, email{" "}
                <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>. We may
                need to verify your identity before acting, and an authorized
                agent may submit a request where the law allows. We will respond
                within the deadlines set by applicable law. If we deny a
                request, you may appeal where that right applies.
              </p>
              <p>
                We do not sell personal information, do not share it for
                cross-context behavioral advertising, and do not intentionally
                collect sensitive personal information to infer characteristics
                about you. You can still contact us with any opt-out or deletion
                request.
              </p>
            </Section>

            <Section
              id="international-transfers"
              index={9}
              title="International transfers"
            >
              <p>
                We and our providers primarily process information in the United
                States, and some providers operate globally. If you access the
                website from another country, your information will be
                transferred to and processed in the United States and other
                countries where our providers operate. Where required, we rely
                on appropriate safeguards offered by our providers, such as
                Standard Contractual Clauses, the UK International Data Transfer
                Addendum, or valid adequacy mechanisms. You can contact us for
                more information about these safeguards.
              </p>
            </Section>

            <Section
              id="childrens-privacy"
              index={10}
              title="Children’s privacy"
            >
              <p>
                The website is not directed to children under 13, and we do not
                knowingly collect personal information from children under 13.
                If you live in a place where a higher age applies (for example,
                up to 16 in parts of Europe), you should use the website only
                with permission from a parent or guardian. If you believe a
                child provided personal information, email us and we will delete
                it.
              </p>
            </Section>

            <Section id="changes" index={11} title="Changes to this policy">
              <p>
                We may update this Privacy Policy from time to time. When we do,
                we will change the “Last updated” date at the top of this page.
                If a change is material, we will provide additional notice where
                required by law. We encourage you to review this page
                periodically.
              </p>
              <p>
                If you have questions about this policy or our handling of your
                information, email{" "}
                <a href={`mailto:${PRIVACY_EMAIL}`}>{PRIVACY_EMAIL}</a>.
              </p>
            </Section>

            <footer className={styles.docFooter}>
              <p>acw — Privacy Policy · Last updated {LEGAL_LAST_UPDATED}</p>
              <Link href="/legal" prefetch={false}>
                Back to Legal
              </Link>
            </footer>
          </article>
        </div>
      </div>
    </div>
  )
}
