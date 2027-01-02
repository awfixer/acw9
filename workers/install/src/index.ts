interface Env {
  DISCORD_CLIENT_ID: string;
  DISCORD_CLIENT_SECRET: string;
  DATABASE_URL: string;
  AUTH_DATABASE_URL: string;
  DISCORD_OAUTH_TOKEN_KEY: string;
  INSTALL_COOKIE_SECRET: string;
}

interface TokenResponse {
  access_token?: unknown;
  refresh_token?: unknown;
  expires_in?: unknown;
  scope?: unknown;
}

const INSTALL_ORIGIN = "https://install.acw.rest";
const CALLBACK_URL = `${INSTALL_ORIGIN}/callback`;
const DISCORD_API = "https://discord.com/api/v10";
const DISCORD_AUTHORIZE = "https://discord.com/oauth2/authorize";
const STATE_COOKIE = "acw_install_state";
const STATE_TTL_SECONDS = 600;

// Request the full user-install/Social SDK scope set. A caller can override
// with `/install?scopes=scope1,scope2` to generate narrower install links.
const DEFAULT_SCOPES = [
  "applications.commands",
  "openid",
  "sdk.social_layer",
  "identify",
  "email",
  "connections",
  "guilds.members.read",
];

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

function randomToken(bytes = 32): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

async function sha256(value: string): Promise<Uint8Array<ArrayBuffer>> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return new Uint8Array(digest) as Uint8Array<ArrayBuffer>;
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

async function signState(value: string, secret: string): Promise<string> {
  const key = await hmacKey(secret);
  const signature = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, encoder.encode(value)),
  );
  return `${value}.${toBase64Url(signature)}`;
}

async function verifyState(token: string, secret: string): Promise<string | null> {
  const dot = token.lastIndexOf(".");
  if (dot <= 0) return null;
  const value = token.slice(0, dot);
  const signature = fromBase64Url(token.slice(dot + 1));
  const key = await hmacKey(secret);
  const ok = await crypto.subtle.verify(
    "HMAC",
    key,
    signature,
    encoder.encode(value),
  );
  return ok ? value : null;
}

async function encryptToken(plaintext: string, secret: string): Promise<string> {
  if (secret.length < 32) throw new Error("DISCORD_OAUTH_TOKEN_KEY is too short.");
  const keyBytes = await sha256(secret);
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "AES-GCM" },
    false,
    ["encrypt"],
  );
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(plaintext),
  );
  return `v1.${toBase64Url(iv)}.${toBase64Url(new Uint8Array(ciphertext))}`;
}

function cookieValue(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

function stateCookie(value: string, maxAge = STATE_TTL_SECONDS): string {
  return `${STATE_COOKIE}=${encodeURIComponent(value)}; Max-Age=${maxAge}; Path=/; HttpOnly; Secure; SameSite=Lax`;
}

function html(title: string, body: string, status = 200): Response {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>body{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;max-width:42rem;margin:4rem auto;padding:0 1rem;background:#fff;color:#000;line-height:1.5}a{color:#000}code{overflow-wrap:anywhere}</style></head><body>${body}</body></html>`,
    { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } },
  );
}

function parseScopes(url: URL): string[] {
  const raw = url.searchParams.get("scopes");
  if (!raw) return DEFAULT_SCOPES;
  const scopes = raw
    .split(/[\s,]+/)
    .map((scope) => scope.trim())
    .filter(Boolean);
  return scopes.length > 0 ? scopes : DEFAULT_SCOPES;
}

function redirect(location: string): Response {
  return new Response(null, {
    status: 302,
    headers: { location, "cache-control": "no-store" },
  });
}

function installReturnUrl(url: URL): string {
  return `${INSTALL_ORIGIN}/install${url.search}`;
}

async function handleInstall(request: Request, env: Env, url: URL): Promise<Response> {
  if (!env.DISCORD_CLIENT_ID || !env.DISCORD_CLIENT_SECRET || !env.INSTALL_COOKIE_SECRET) {
    return html("Install unavailable", "<h1>Install unavailable</h1><p>Missing Discord OAuth configuration.</p>", 503);
  }

  const returnTo = installReturnUrl(url);
  const sessionResult = await acwSession(request);
  if (sessionResult.state === "unavailable") {
    return html(
      "Install unavailable",
      "<h1>Install unavailable</h1><p>Could not verify your ACW account right now. Try again in a moment.</p>",
      503,
    );
  }
  if (sessionResult.state === "signed_out") {
    const signup = `https://accounts.acw.rest/signup?redirect=${encodeURIComponent(returnTo)}`;
    return redirect(signup);
  }
  if (!sessionResult.emailVerified || !sessionResult.mfaVerified) {
    const mfa = `https://accounts.acw.rest/mfa?redirect=${encodeURIComponent(returnTo)}`;
    return redirect(mfa);
  }

  const scopes = parseScopes(url);
  const nextParam = url.searchParams.get("next") || "";
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/success";
  const state = randomToken();
  const verifier = randomToken(48);
  const challenge = toBase64Url(await sha256(verifier));

  const payload = toBase64Url(
    encoder.encode(
      JSON.stringify({ s: state, v: verifier, scopes, next, e: Math.floor(Date.now() / 1000) + STATE_TTL_SECONDS }),
    ),
  );
  const signed = await signState(payload, env.INSTALL_COOKIE_SECRET);

  const authorize = new URL(DISCORD_AUTHORIZE);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("client_id", env.DISCORD_CLIENT_ID);
  authorize.searchParams.set("scope", scopes.join(" "));
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("redirect_uri", CALLBACK_URL);
  authorize.searchParams.set("code_challenge", challenge);
  authorize.searchParams.set("code_challenge_method", "S256");
  authorize.searchParams.set("integration_type", "1");
  authorize.searchParams.set("prompt", "consent");

  return new Response(null, {
    status: 302,
    headers: {
      location: authorize.toString().replaceAll("+", "%20"),
      "set-cookie": stateCookie(signed),
      "cache-control": "no-store",
    },
  });
}

async function discordTokenExchange(input: {
  code: string;
  verifier: string;
  env: Env;
}): Promise<TokenResponse> {
  const form = new URLSearchParams({
    grant_type: "authorization_code",
    code: input.code,
    redirect_uri: CALLBACK_URL,
    code_verifier: input.verifier,
  });
  const response = await fetch(`${DISCORD_API}/oauth2/token`, {
    method: "POST",
    headers: {
      authorization: `Basic ${btoa(`${input.env.DISCORD_CLIENT_ID}:${input.env.DISCORD_CLIENT_SECRET}`)}`,
      "content-type": "application/x-www-form-urlencoded",
      accept: "application/json",
    },
    body: form.toString(),
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Discord token exchange failed (HTTP ${response.status}): ${text.slice(0, 300)}`);
  }
  return (await response.json()) as TokenResponse;
}

async function discordUser(accessToken: string): Promise<{ id: string; username: string; globalName: string | null }> {
  const response = await fetch(`${DISCORD_API}/users/@me`, {
    headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
  });
  if (!response.ok) throw new Error(`Discord user lookup failed (HTTP ${response.status})`);
  const data = (await response.json()) as { id?: unknown; username?: unknown; global_name?: unknown };
  if (typeof data.id !== "string" || !data.id) throw new Error("Discord returned no user id.");
  return {
    id: data.id,
    username: typeof data.username === "string" ? data.username : "",
    globalName: typeof data.global_name === "string" && data.global_name ? data.global_name : null,
  };
}

async function handleCallback(request: Request, env: Env, url: URL): Promise<Response> {
  const error = url.searchParams.get("error");
  if (error) {
    return html(
      "Install failed",
      `<h1>Install failed</h1><p>${escapeHtml(error)}: ${escapeHtml(url.searchParams.get("error_description") ?? "")}</p>`,
      400,
    );
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookie = cookieValue(request, STATE_COOKIE);
  if (!code || !state || !cookie) {
    return html("Install failed", "<h1>Install failed</h1><p>Missing OAuth state or authorization code.</p>", 400);
  }

  const unsigned = await verifyState(cookie, env.INSTALL_COOKIE_SECRET);
  if (!unsigned) {
    return html("Install failed", "<h1>Install failed</h1><p>Install session is invalid or expired.</p>", 400);
  }

  let pending: { s?: unknown; v?: unknown; scopes?: unknown; next?: unknown; e?: unknown };
  try {
    pending = JSON.parse(decoder.decode(fromBase64Url(unsigned)));
  } catch {
    return html("Install failed", "<h1>Install failed</h1><p>Install session is invalid.</p>", 400);
  }

  const now = Math.floor(Date.now() / 1000);
  if (
    pending.s !== state ||
    typeof pending.v !== "string" ||
    typeof pending.e !== "number" ||
    pending.e < now
  ) {
    return html("Install failed", "<h1>Install failed</h1><p>Install session expired or state mismatch. Start again.</p>", 400);
  }

  try {
    const tokens = await discordTokenExchange({ code, verifier: pending.v, env });
    const accessToken = typeof tokens.access_token === "string" ? tokens.access_token : "";
    const refreshToken = typeof tokens.refresh_token === "string" && tokens.refresh_token ? tokens.refresh_token : null;
    const expiresIn = typeof tokens.expires_in === "number" && tokens.expires_in > 0 ? tokens.expires_in : 0;
    const scope = typeof tokens.scope === "string" ? tokens.scope : "";
    if (!accessToken || expiresIn <= 0) throw new Error("Discord returned an invalid token response.");

    const user = await discordUser(accessToken);
    const expiresAt = new Date(Date.now() + expiresIn * 1000);
    const encryptedAccess = await encryptToken(accessToken, env.DISCORD_OAUTH_TOKEN_KEY);
    const encryptedRefresh = refreshToken
      ? await encryptToken(refreshToken, env.DISCORD_OAUTH_TOKEN_KEY)
      : null;

    const { neon } = await import("@neondatabase/serverless");
    const sql = neon(env.DATABASE_URL);
    await sql`
      INSERT INTO bot_discord_user_tokens
        (discord_user_id, username, global_name, access_token, refresh_token, token_expires_at, scope, updated_at)
      VALUES
        (${user.id}, ${user.username}, ${user.globalName}, ${encryptedAccess}, ${encryptedRefresh}, ${expiresAt.toISOString()}, ${scope}, now())
      ON CONFLICT (discord_user_id) DO UPDATE SET
        username = EXCLUDED.username,
        global_name = EXCLUDED.global_name,
        access_token = EXCLUDED.access_token,
        refresh_token = EXCLUDED.refresh_token,
        token_expires_at = EXCLUDED.token_expires_at,
        scope = EXCLUDED.scope,
        updated_at = now()
    `;

    const nextPath =
      typeof pending.next === "string" && pending.next.startsWith("/") && !pending.next.startsWith("//")
        ? pending.next
        : "/success";

    return new Response(null, {
      status: 302,
      headers: {
        location: nextPath,
        "set-cookie": stateCookie("", 0),
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    return html(
      "Install failed",
      `<h1>Install failed</h1><p>${escapeHtml(error instanceof Error ? error.message : String(error))}</p>`,
      500,
    );
  }
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function randomHex(bytes = 32): string {
  const hex = crypto.getRandomValues(new Uint8Array(bytes));
  return Array.from(hex, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function neonDb(url: string) {
  const { neon } = await import("@neondatabase/serverless");
  return neon(url);
}

interface CompanionAuth {
  token_hash: string;
  discord_user_id: string;
  auth_user_id: string;
  scopes: string;
}

function scopeSet(scope: string): Set<string> {
  return new Set(scope.split(/\s+/).filter(Boolean));
}

function hasAdvancedScopes(scope: string): boolean {
  const scopes = scopeSet(scope);
  return (
    scopes.has("sdk.social_layer") ||
    (scopes.has("dm_channels.messages.read") && scopes.has("dm_channels.messages.write"))
  );
}

async function companionAuth(request: Request, env: Env): Promise<CompanionAuth | null> {
  const header = request.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) return null;
  const hash = await sha256Hex(token);
  const sql = await neonDb(env.DATABASE_URL);
  const rows = await sql`
    SELECT discord_user_id, auth_user_id, scopes
    FROM bot_companion_tokens
    WHERE token_hash = ${hash} AND expires_at > now()
    LIMIT 1
  `;
  const row = (rows as Array<Record<string, unknown>>)[0];
  if (!row) return null;
  await sql`
    UPDATE bot_companion_tokens
    SET last_used_at = now()
    WHERE token_hash = ${hash}
      AND (last_used_at IS NULL OR last_used_at < now() - interval '5 minutes')
  `;
  return {
    token_hash: hash,
    discord_user_id: String(row.discord_user_id),
    auth_user_id: String(row.auth_user_id),
    scopes: String(row.scopes || ""),
  };
}

type AcwSessionResult =
  | {
      state: "ok";
      userId: string;
      email: string | null;
      emailVerified: boolean;
      mfaVerified: boolean;
    }
  | { state: "signed_out" }
  | { state: "unavailable" };

async function acwSession(request: Request): Promise<AcwSessionResult> {
  const cookie = request.headers.get("cookie");
  if (!cookie) return { state: "signed_out" };
  try {
    const response = await fetch("https://accounts.acw.rest/api/auth/get-session", {
      headers: { cookie, accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return { state: "unavailable" };
    const data = (await response.json()) as {
      user?: { id?: unknown; email?: unknown; emailVerified?: unknown };
      session?: { mfaVerified?: unknown };
    };
    const userId = typeof data?.user?.id === "string" ? data.user.id : "";
    if (!userId) return { state: "signed_out" };
    return {
      state: "ok",
      userId,
      email: typeof data.user?.email === "string" ? data.user.email : null,
      emailVerified: data.user?.emailVerified === true,
      mfaVerified: data.session?.mfaVerified === true,
    };
  } catch {
    return { state: "unavailable" };
  }
}

async function linkedDiscordId(env: Env, authUserId: string): Promise<string | null> {
  const sql = await neonDb(env.AUTH_DATABASE_URL);
  const rows = await sql`
    SELECT account_id FROM account
    WHERE user_id = ${authUserId} AND provider_id = 'discord'
    ORDER BY updated_at DESC
    LIMIT 1
  `;
  const row = (rows as Array<Record<string, unknown>>)[0];
  return row && typeof row.account_id === "string" && row.account_id ? row.account_id : null;
}

async function installedDiscordScope(env: Env, discordUserId: string): Promise<string | null> {
  const sql = await neonDb(env.DATABASE_URL);
  const rows = await sql`
    SELECT scope FROM bot_discord_user_tokens
    WHERE discord_user_id = ${discordUserId}
    LIMIT 1
  `;
  const row = (rows as Array<Record<string, unknown>>)[0];
  return row ? String(row.scope || "") : null;
}

function linkButton(href: string, label: string): string {
  return `<p><a href="${escapeHtml(href)}" style="display:inline-block;border:1px solid #000;padding:0.6rem 0.9rem;text-decoration:none">${escapeHtml(label)}</a></p>`;
}

async function handleCompanion(request: Request, env: Env, url: URL): Promise<Response> {
  const extensionId = url.searchParams.get("extension_id") || "";
  const validExtensionId = /^[a-p]{32}$/.test(extensionId) ? extensionId : "";
  const retryPath = `/companion${validExtensionId ? `?extension_id=${encodeURIComponent(validExtensionId)}` : ""}`;

  const sessionResult = await acwSession(request);
  if (sessionResult.state === "unavailable") {
    return html(
      "Sign-in unavailable",
      "<h1>Sign-in unavailable</h1><p>Could not verify your ACW account right now. Try again in a moment.</p>",
      503,
    );
  }
  if (sessionResult.state === "signed_out") {
    const login = `https://accounts.acw.rest/login?redirect=${encodeURIComponent(`${INSTALL_ORIGIN}${retryPath}`)}`;
    return html(
      "Sign in required",
      `<h1>Sign in required</h1><p>Why: the Discord companion only links to an ACW account.</p>${linkButton(login, "Sign in to ACW")}<p>After signing in, return to <code>${escapeHtml(retryPath)}</code>.</p>`,
      401,
    );
  }

  const session = sessionResult;
  if (!session.emailVerified || !session.mfaVerified) {
    const mfa = `https://accounts.acw.rest/mfa?redirect=${encodeURIComponent(`${INSTALL_ORIGIN}${retryPath}`)}`;
    return html(
      "Passkey verification required",
      `<h1>Passkey verification required</h1><p>Why: the Discord companion only links to an ACW account with a verified email and passkey MFA session.</p>${linkButton(mfa, "Verify with your passkey")}<p>After verifying, you will return here to connect the extension.</p>`,
      403,
    );
  }

  if (!env.AUTH_DATABASE_URL) {
    return html("Companion unavailable", "<h1>Companion unavailable</h1><p>Why: AUTH_DATABASE_URL is not configured.</p>", 503);
  }

  const discordId = await linkedDiscordId(env, session.userId);
  if (!discordId) {
    return html(
      "Discord account not linked",
      `<h1>Discord account not linked</h1><p>Why: your ACW account has no linked Discord account.</p>${linkButton("https://dash.acw.rest/dash/connections", "Open Connections to link Discord")}<p>After linking, return to <code>${escapeHtml(retryPath)}</code>.</p>`,
      403,
    );
  }

  const installedScope = await installedDiscordScope(env, discordId);
  if (installedScope === null || !hasAdvancedScopes(installedScope)) {
    const installNext = encodeURIComponent(retryPath);
    return html(
      "Install required",
      `<h1>Install required</h1><p>Why: the advanced Discord permissions are not installed for <code>${escapeHtml(discordId)}</code>.</p>${linkButton(`https://install.acw.rest/install?next=${installNext}`, "Run the Discord install")}<p>After installing, you will return here to connect the extension.</p>`,
      403,
    );
  }

  if (!validExtensionId) {
    return html(
      "Open from the extension",
      `<h1>Open this page from the extension</h1><p>Open the ACW Discord Companion extension popup and click <strong>Connect ACW account</strong>. The extension passes its ID so this page can hand it a token.</p><p>Signed in as <code>${escapeHtml(session.email || session.userId)}</code>; Discord <code>${escapeHtml(discordId)}</code>.</p>`,
    );
  }

  const token = randomToken(32);
  const tokenHash = await sha256Hex(token);
  const sql = await neonDb(env.DATABASE_URL);
  await sql`DELETE FROM bot_companion_tokens WHERE expires_at <= now()`;
  await sql`
    DELETE FROM bot_companion_tokens
    WHERE auth_user_id = ${session.userId} AND discord_user_id = ${discordId}
  `;
  await sql`
    INSERT INTO bot_companion_tokens
      (token_hash, discord_user_id, auth_user_id, scopes, expires_at)
    VALUES
      (${tokenHash}, ${discordId}, ${session.userId}, ${installedScope}, now() + interval '30 days')
  `;

  const message = JSON.stringify({
    type: "acw-companion-connect",
    companionToken: token,
    discordUserId: discordId,
    scopes: installedScope,
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
  }).replaceAll("<", "\\u003c");

  return html(
    "Connect extension",
    `<h1>Connecting extension</h1>
     <p id="status">Sending credentials to the ACW Discord Companion extension…</p>
     <script>
       const extensionId = ${JSON.stringify(validExtensionId)};
       const message = ${message};
       const status = document.getElementById("status");
       try {
         if (!window.chrome || !chrome.runtime || !chrome.runtime.sendMessage) {
           status.textContent = "Extension messaging is unavailable. Open this page from the extension popup.";
         } else {
           chrome.runtime.sendMessage(extensionId, message, (reply) => {
             if (chrome.runtime.lastError || !reply || !reply.ok) {
               status.innerHTML = "Could not reach the extension. Make sure ACW Discord Companion is installed and enabled, then reload this page or open it from the extension popup.";
             } else {
               status.textContent = "Connected. You can close this tab and return to Discord.";
             }
           });
         }
       } catch (error) {
         status.textContent = "Could not reach the extension: " + String(error);
       }
     </script>`,
  );
}

async function handleCompanionClaim(request: Request, env: Env): Promise<Response> {
  const auth = await companionAuth(request, env);
  if (!auth) {
    return Response.json(
      { error: "companion_auth_required", resolution_url: `${INSTALL_ORIGIN}/companion` },
      { status: 401 },
    );
  }

  const linked = await linkedDiscordId(env, auth.auth_user_id);
  if (linked !== auth.discord_user_id) {
    const sql = await neonDb(env.DATABASE_URL);
    await sql`DELETE FROM bot_companion_tokens WHERE token_hash = ${auth.token_hash}`;
    return Response.json(
      {
        error: "acw_link_required",
        message:
          "Your ACW account no longer has this Discord account linked. Link Discord again, then reconnect the extension.",
        resolution_url: "https://dash.acw.rest/dash/connections",
      },
      { status: 403 },
    );
  }

  const scope = await installedDiscordScope(env, auth.discord_user_id);
  if (scope === null || !hasAdvancedScopes(scope)) {
    return Response.json(
      {
        error: "install_required",
        message:
          "The advanced Discord permissions are not installed. Run install.acw.rest/install, then reconnect the extension.",
        resolution_url: "https://install.acw.rest/install",
      },
      { status: 403 },
    );
  }

  const sql = await neonDb(env.DATABASE_URL);
  const claimed = await sql`
    UPDATE bot_companion_jobs
    SET status = 'claimed', claimed_at = now()
    WHERE id = (
      SELECT id
      FROM bot_companion_jobs
      WHERE discord_user_id = ${auth.discord_user_id}
        AND status = 'pending'
        AND expires_at > now()
      ORDER BY requested_at
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    RETURNING id, channel_id, action
  `;
  const row = (claimed as Array<Record<string, unknown>>)[0];
  if (!row) return Response.json({ job: null });

  return Response.json({
    job: {
      id: String(row.id),
      channel_id: String(row.channel_id),
      action: String(row.action),
    },
  });
}

async function handleCompanionComplete(request: Request, env: Env, jobId: string): Promise<Response> {
  const auth = await companionAuth(request, env);
  if (!auth) {
    return Response.json(
      { error: "companion_auth_required", resolution_url: `${INSTALL_ORIGIN}/companion` },
      { status: 401 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "invalid_json" }, { status: 400 });
  }

  const status = body.status === "completed" ? "completed" : "error";
  const result = body.result && typeof body.result === "object" ? body.result : null;
  const resultJson = result ? JSON.stringify(result) : null;
  const error = typeof body.error === "string" ? body.error.slice(0, 1000) : null;
  const sql = await neonDb(env.DATABASE_URL);
  const updated = await sql`
    UPDATE bot_companion_jobs
    SET status = ${status},
        completed_at = now(),
        result = ${resultJson}::jsonb,
        error = ${error}
    WHERE id = ${jobId}
      AND discord_user_id = ${auth.discord_user_id}
      AND status IN ('claimed', 'pending')
    RETURNING id
  `;
  if ((updated as Array<Record<string, unknown>>).length === 0) {
    return Response.json({ error: "job_not_found" }, { status: 404 });
  }
  return Response.json({ ok: true });
}

async function handleCompanionDisconnect(request: Request, env: Env): Promise<Response> {
  const auth = await companionAuth(request, env);
  if (!auth) return Response.json({ ok: true });
  const sql = await neonDb(env.DATABASE_URL);
  await sql`DELETE FROM bot_companion_tokens WHERE token_hash = ${auth.token_hash}`;
  return Response.json({ ok: true });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      return new Response("ok", { status: 200, headers: { "content-type": "text/plain" } });
    }
    if (url.pathname === "/install" || url.pathname === "/") {
      return handleInstall(request, env, url);
    }
    if (url.pathname === "/callback") {
      return handleCallback(request, env, url);
    }
    if (url.pathname === "/success") {
      return html(
        "Kingdom Bot installed",
        "<h1>Kingdom Bot installed</h1><p>Your Discord account is connected. You can close this window and return to Discord.</p>",
      );
    }
    if (url.pathname === "/companion") {
      return handleCompanion(request, env, url);
    }
    if (url.pathname === "/companion/jobs/claim" && request.method === "POST") {
      return handleCompanionClaim(request, env);
    }
    if (url.pathname === "/companion/disconnect" && request.method === "POST") {
      return handleCompanionDisconnect(request, env);
    }
    const completeMatch = url.pathname.match(/^\/companion\/jobs\/([^/]+)\/complete$/);
    if (completeMatch && request.method === "POST") {
      return handleCompanionComplete(request, env, decodeURIComponent(completeMatch[1]!));
    }
    return html("Not found", "<h1>Not found</h1>", 404);
  },
};
