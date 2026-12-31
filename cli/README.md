# acw

Single-binary CLI and TUI for ACW.

## Commands

- `acw` — open the TUI (press `q`, `Esc`, or `Ctrl-C` to quit).
- `acw auth login [--no-browser]` — sign in through Clerk OAuth (authorization code + PKCE with a loopback callback). The Clerk production instance sends consent through `https://acw.rest/oauth/consent`.
- `acw auth status` — print the stored authentication status.
- `acw auth logout` — remove stored credentials.
- `acw subscription` — show the signed-in user's subscription status from `https://api.acw.rest`.
- `acw fetch <key>` — stream an object from the private Tigris bucket `build-objects` to stdout. `test/girl` is aliased to `test/girl.jpg`. The CLI asks the ACW API for the bucket credentials using the stored Clerk OAuth access token; no Tigris credentials live in the CLI environment.

## Configuration

OAuth defaults point at the `acw CLI` public OAuth application on the ACW Clerk production instance (`https://clerk.acw.rest`, client id `YeMuH6EuDLqWwFaa`). Override with `ACW_CLERK_ISSUER`, `ACW_CLERK_CLIENT_ID`, or `ACW_CLERK_SCOPES`. Credentials are stored in `${XDG_CONFIG_HOME:-$HOME/.config}/acw/auth.json` with mode `0600`.

The API base URL defaults to `https://api.acw.rest`; override it with `ACW_API_URL` when testing locally.

## Development

```sh
cargo check --workspace
cargo test --workspace
cargo run -p acw -- --help
```
