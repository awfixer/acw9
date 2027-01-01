export const LEGAL_LAST_UPDATED = "December 31, 2026"
export const LEGAL_LAST_UPDATED_ISO = "2026-12-31"
export const PRIVACY_EMAIL = "support@acw.rest"
export const GRAFANA_SUBPROCESSORS_URL =
  "https://grafana.com/legal/list-of-subprocessors/"

export type ServiceProviderKind =
  "subprocessor" | "service-provider" | "observability"

export const SERVICE_PROVIDER_KIND_LABELS: Readonly<
  Record<ServiceProviderKind, string>
> = {
  subprocessor: "Subprocessor",
  "service-provider": "Service provider",
  observability: "Observability provider",
}

export interface ServiceProvider {
  readonly id: string
  readonly name: string
  readonly kind: ServiceProviderKind
  readonly role: string
  readonly data: string
  readonly location: string
}

export const SERVICE_PROVIDERS: readonly ServiceProvider[] = [
  {
    id: "cloudflare",
    name: "Cloudflare, Inc.",
    kind: "subprocessor",
    role: "DNS, network security, and challenge checks (including challenges that may appear during sign-in).",
    data: "IP address, request metadata, device and browser signals, and challenge results.",
    location: "Global network",
  },
  {
    id: "vercel",
    name: "Vercel Inc.",
    kind: "subprocessor",
    role: "Hosting, serverless functions, Web Analytics, Speed Insights, and BotID.",
    data: "IP address, request and device or browser data, page views, Core Web Vitals, and bot-detection signals.",
    location: "United States and global edge network",
  },
  {
    id: "aws",
    name: "Amazon Web Services, Inc. (AWS America)",
    kind: "subprocessor",
    role: "Cloud infrastructure services.",
    data: "Information we send to or store with those services, plus operational logs.",
    location: "United States",
  },
  {
    id: "fly",
    name: "Fly.io, Inc.",
    kind: "subprocessor",
    role: "Application hosting and cloud infrastructure.",
    data: "Information we send to or store with those services, plus operational logs.",
    location: "United States and other regions where Fly.io operates",
  },
  {
    id: "clerk",
    name: "Clerk, Inc.",
    kind: "service-provider",
    role: "Authentication, accounts, organizations, waitlists, API keys, and OAuth consent.",
    data: "Name, email address, profile image, organization membership, sign-in credentials and tokens, IP address, device and browser data, session cookies, and diagnostic SDK telemetry.",
    location: "United States",
  },
  {
    id: "fingerprint",
    name: "Fingerprint (FingerprintJS, Inc.)",
    kind: "service-provider",
    role: "Device identification and bot or fraud detection.",
    data: "Browser and device characteristics, network information such as IP address and approximate location, identifiers stored in your browser, and visitor and event IDs.",
    location: "United States (US region)",
  },
  {
    id: "resend",
    name: "Resend, Inc.",
    kind: "service-provider",
    role: "Delivery of support emails.",
    data: "Your email address, support topic, message, idempotency key, and email delivery metadata.",
    location: "United States",
  },
  {
    id: "grafana",
    name: "Grafana Labs, Inc. (Grafana Cloud)",
    kind: "observability",
    role: "Observability and monitoring. The Grafana Cloud stack is not currently connected to this website and is not receiving website data.",
    data: "Operational telemetry such as logs, metrics, traces, and diagnostic data if we connect the website or other services to it.",
    location: "United States (default region)",
  },
]

export interface GrafanaSubprocessor {
  readonly name: string
  readonly country: string
  readonly purpose: string
}

export const GRAFANA_SUBPROCESSORS: readonly GrafanaSubprocessor[] = [
  {
    name: "Alphabet Inc., Google (GCP)",
    country: "United States (default)*",
    purpose: "Infrastructure, cloud service provider, and AI feature",
  },
  {
    name: "Amazon.com, Inc. (AWS)",
    country: "United States (default)*",
    purpose: "Infrastructure, cloud service provider, and AI feature",
  },
  {
    name: "Anthropic",
    country: "United States (default)",
    purpose: "AI functionality",
  },
  {
    name: "Cloudflare, Inc.",
    country: "United States (default)",
    purpose: "Security",
  },
  {
    name: "Microsoft Corporation (Azure)",
    country: "United States (default)*",
    purpose: "Infrastructure, cloud service provider",
  },
  {
    name: "OpenAI",
    country: "United States (default)",
    purpose: "AI functionality",
  },
  {
    name: "Palantir Technologies Inc.",
    country: "United States (default)",
    purpose: "For customers using Grafana's Federal Cloud offering",
  },
  {
    name: "Twilio Inc. (SendGrid)",
    country: "United States (default)",
    purpose: "Email and alerting for SaaS",
  },
]

export const GRAFANA_SUBPROCESSORS_NOTE =
  "Additional regions such as the EU are available for some services, and customers may select other primary regions subject to availability."

export const WEBSITE_STACK: readonly string[] = [
  "Next.js and React for the App Router, server-rendered pages, and interactive navigation.",
  "TypeScript, Bun, and Turborepo for the codebase and build tooling.",
  "Tailwind CSS, shadcn/ui, and Clerk's shadcn theme for styling and interface components.",
  "next-themes for the light and dark appearance preference stored in your browser.",
  "TanStack Form and valibot for the support form and its validation rules.",
  "Geist and Geist Mono typefaces for acw, and OpenMono for the Build pages, all self-hosted at build time through next/font, so the fonts make no runtime request to Google.",
]
