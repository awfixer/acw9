import type { Metadata } from "next"

export const metadata: Metadata = {
  title: "UMCP — acw",
  description:
    "MCP servers we host and manage, optimized for Build, usable by all.",
}

const servers = [
  {
    name: "ex",
    description: "MCP server for hex.pm and hexdocs.pm.",
    url: "ex.umcp.app/mcp",
  },
  {
    name: "rs",
    description: "MCP server for crates.io and docs.rs.",
    url: "rs.umcp.app/mcp",
  },
] as const

export default function UmcpPage() {
  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <div className="flex w-full max-w-xl flex-col gap-8">
        <div className="flex flex-col gap-2 text-center">
          <h1 className="text-2xl font-medium text-balance">
            MCP servers we host and manage, optimized for Build, usable by all
          </h1>
          <p className="text-sm text-muted-foreground">
            Neither server is live yet.
          </p>
        </div>
        <ul className="flex flex-col gap-3">
          {servers.map((server) => (
            <li
              key={server.name}
              className="flex flex-col gap-3 rounded-lg border border-border p-4 text-left sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <h2 className="font-mono text-base font-medium">
                    {server.name}
                  </h2>
                  <span className="rounded-full border border-border px-2 py-0.5 font-mono text-xs tracking-wider text-muted-foreground uppercase">
                    Not live yet
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">
                  {server.description}
                </p>
              </div>
              <code className="font-mono text-sm break-all sm:text-right">
                {server.url}
              </code>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}
