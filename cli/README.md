# acw

Single-binary CLI and TUI for ACW.

## Commands

- `acw` — open the TUI (press `q`, `Esc`, or `Ctrl-C` to quit).
- `acw auth login [--no-browser]` — sign in through Clerk OAuth (authorization code + PKCE with a loopback callback). The Clerk production instance sends consent through `https://acw.rest/oauth/consent`.
- `acw auth status` — print the stored authentication status.
- `acw auth logout` — remove stored credentials.
- `acw fetch <key>` — stream an object from the private Tigris bucket `build-objects` to stdout. `test/girl` is aliased to `test/girl.jpg`.

## Configuration

OAuth defaults point at the `acw CLI` public OAuth application on the ACW Clerk production instance (`https://clerk.acw.rest`, client id `YeMuH6EuDLqWwFaa`). Override with `ACW_CLERK_ISSUER`, `ACW_CLERK_CLIENT_ID`, or `ACW_CLERK_SCOPES`. Credentials are stored in `${XDG_CONFIG_HOME:-$HOME/.config}/acw/auth.json` with mode `0600`.

`acw fetch` uses the S3-compatible Tigris API through `aws-sdk-s3`:

- `TIGRIS_STORAGE_ACCESS_KEY_ID`
- `TIGRIS_STORAGE_SECRET_ACCESS_KEY`
- optional: `TIGRIS_STORAGE_SESSION_TOKEN`, `TIGRIS_STORAGE_BUCKET` (default `build-objects`), `TIGRIS_STORAGE_ENDPOINT` (default `https://t3.storage.dev`)

For local development these can live in a gitignored `.env`; the binary reads process environment only, so `set -a; source .env; set +a` before running.

## Development

```sh
cargo check --workspace
cargo test --workspace
cargo run -p acw -- --help
```
