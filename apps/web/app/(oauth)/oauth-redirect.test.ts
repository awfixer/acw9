import { describe, expect, test, vi } from "vitest"

import { redirectToSignIn } from "./oauth-redirect"

describe("redirectToSignIn", () => {
  test("navigates to sign-in with the current URL as redirect_url", () => {
    const replace = vi.fn<(url: string) => void>()

    redirectToSignIn({
      href: "https://acw.rest/oauth/consent?client_id=abc",
      replace,
    })

    expect(replace).toHaveBeenCalledWith(
      "/sign-in?redirect_url=https%3A%2F%2Facw.rest%2Foauth%2Fconsent%3Fclient_id%3Dabc",
    )
  })
})
