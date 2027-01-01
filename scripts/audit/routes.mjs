// Routes the audit covers. The app has a small fixed route tree, so the
// roster is declared here: every page route (the 404 probes and interactive
// checks are exercised in the audit flow in axe.mjs). Add new routes here.
const CORE_ROUTES = [
  "/",
  "/build",
  "/build/plans",
  "/build/models",
  "/build/enterprise",
  "/build/docs",
  "/umcp",
  "/support",
  "/legal",
  "/legal/privacy",
]

function normalizePath(pathname) {
  if (pathname.length > 1) return pathname.replace(/\/+$/u, "")
  return pathname
}

export function discoverRoutes(_baseUrl) {
  return CORE_ROUTES.map((route) => normalizePath(route))
}
