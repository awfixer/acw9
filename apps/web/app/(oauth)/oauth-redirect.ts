export function redirectToSignIn(
  location: Pick<Location, "href" | "replace"> = window.location,
) {
  location.replace(`/sign-in?redirect_url=${encodeURIComponent(location.href)}`)
}
