import { Elysia } from "elysia"

import { createApp, createConfigurationErrorApp } from "./application"
import { createClerkGateway } from "./clerk"
import { loadEnv } from "./env"

function buildApp() {
  try {
    const env = loadEnv(process.env)
    return new Elysia().use(createApp({ env, clerk: createClerkGateway(env) }))
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown error"
    console.error("acw-api configuration error:", message)
    return new Elysia().use(createConfigurationErrorApp())
  }
}

const app = buildApp()
const port = Number(process.env.PORT ?? 3000)

Bun.serve({
  port,
  fetch: (request) => app.handle(request),
})
