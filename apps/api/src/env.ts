export const DEFAULT_OAUTH_CLIENT_ID = "YeMuH6EuDLqWwFaa"
export const DEFAULT_STORAGE_BUCKET = "build-objects"
export const DEFAULT_STORAGE_ENDPOINT = "https://t3.storage.dev"

export type StorageSettings = {
  bucket: string
  endpoint: string
  accessKeyId: string
  secretAccessKey: string
  sessionToken: string | null
}

export type ApiEnv = {
  clerkSecretKey: string
  clerkPublishableKey: string
  oauthClientId: string
  storage: StorageSettings
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "ConfigError"
  }
}

function required(
  source: Readonly<Record<string, string | undefined>>,
  name: string,
): string {
  const value = source[name]?.trim()
  if (value === undefined || value.length === 0) {
    throw new ConfigError(`missing required environment variable ${name}`)
  }
  return value
}

function optional(
  source: Readonly<Record<string, string | undefined>>,
  name: string,
  fallback: string,
): string {
  const value = source[name]?.trim()
  return value === undefined || value.length === 0 ? fallback : value
}

function optionalOrNull(
  source: Readonly<Record<string, string | undefined>>,
  name: string,
): string | null {
  const value = source[name]?.trim()
  return value === undefined || value.length === 0 ? null : value
}

export function loadEnv(
  source: Readonly<Record<string, string | undefined>> = process.env,
): ApiEnv {
  return {
    clerkSecretKey: required(source, "CLERK_SECRET_KEY"),
    clerkPublishableKey: required(source, "CLERK_PUBLISHABLE_KEY"),
    oauthClientId: optional(
      source,
      "ACW_OAUTH_CLIENT_ID",
      DEFAULT_OAUTH_CLIENT_ID,
    ),
    storage: {
      bucket: optional(source, "TIGRIS_STORAGE_BUCKET", DEFAULT_STORAGE_BUCKET),
      endpoint: optional(
        source,
        "TIGRIS_STORAGE_ENDPOINT",
        DEFAULT_STORAGE_ENDPOINT,
      ),
      accessKeyId: required(source, "TIGRIS_STORAGE_ACCESS_KEY_ID"),
      secretAccessKey: required(source, "TIGRIS_STORAGE_SECRET_ACCESS_KEY"),
      sessionToken: optionalOrNull(source, "TIGRIS_STORAGE_SESSION_TOKEN"),
    },
  }
}
