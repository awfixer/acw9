import { describe, expect, it } from "vitest"

import {
  ConfigError,
  DEFAULT_OAUTH_CLIENT_ID,
  DEFAULT_STORAGE_BUCKET,
  DEFAULT_STORAGE_ENDPOINT,
  loadEnv,
} from "./env"

const requiredSource = {
  CLERK_SECRET_KEY: "sk_test_secret",
  CLERK_PUBLISHABLE_KEY: "pk_test_publishable",
  TIGRIS_STORAGE_ACCESS_KEY_ID: "access",
  TIGRIS_STORAGE_SECRET_ACCESS_KEY: "secret",
}

describe("loadEnv", () => {
  it("loads required secrets and applies defaults", () => {
    expect(loadEnv(requiredSource)).toEqual({
      clerkSecretKey: "sk_test_secret",
      clerkPublishableKey: "pk_test_publishable",
      oauthClientId: DEFAULT_OAUTH_CLIENT_ID,
      storage: {
        bucket: DEFAULT_STORAGE_BUCKET,
        endpoint: DEFAULT_STORAGE_ENDPOINT,
        accessKeyId: "access",
        secretAccessKey: "secret",
        sessionToken: null,
      },
    })
  })

  it("honors explicit overrides and trims values", () => {
    const env = loadEnv({
      ...requiredSource,
      CLERK_SECRET_KEY: "  sk_live_secret  ",
      CLERK_PUBLISHABLE_KEY: " pk_live_publishable ",
      ACW_OAUTH_CLIENT_ID: " client_other ",
      TIGRIS_STORAGE_ACCESS_KEY_ID: " key ",
      TIGRIS_STORAGE_SECRET_ACCESS_KEY: " secret-value ",
      TIGRIS_STORAGE_SESSION_TOKEN: " session ",
      TIGRIS_STORAGE_BUCKET: " bucket-other ",
      TIGRIS_STORAGE_ENDPOINT: " https://storage.example ",
    })

    expect(env).toEqual({
      clerkSecretKey: "sk_live_secret",
      clerkPublishableKey: "pk_live_publishable",
      oauthClientId: "client_other",
      storage: {
        bucket: "bucket-other",
        endpoint: "https://storage.example",
        accessKeyId: "key",
        secretAccessKey: "secret-value",
        sessionToken: "session",
      },
    })
  })

  it.each([
    "CLERK_SECRET_KEY",
    "CLERK_PUBLISHABLE_KEY",
    "TIGRIS_STORAGE_ACCESS_KEY_ID",
    "TIGRIS_STORAGE_SECRET_ACCESS_KEY",
  ])("rejects a missing %s", (name) => {
    const source = { ...requiredSource, [name]: undefined }
    expect(() => loadEnv(source)).toThrow(ConfigError)
    expect(() => loadEnv(source)).toThrow(name)
  })

  it("rejects blank required values and falls back on blank optionals", () => {
    expect(() =>
      loadEnv({ ...requiredSource, CLERK_SECRET_KEY: "   " }),
    ).toThrow(/CLERK_SECRET_KEY/u)

    const env = loadEnv({
      ...requiredSource,
      TIGRIS_STORAGE_SESSION_TOKEN: "   ",
      TIGRIS_STORAGE_BUCKET: " ",
      TIGRIS_STORAGE_ENDPOINT: "",
      ACW_OAUTH_CLIENT_ID: " ",
    })
    expect(env.storage.sessionToken).toBeNull()
    expect(env.storage.bucket).toBe(DEFAULT_STORAGE_BUCKET)
    expect(env.storage.endpoint).toBe(DEFAULT_STORAGE_ENDPOINT)
    expect(env.oauthClientId).toBe(DEFAULT_OAUTH_CLIENT_ID)
  })
})
