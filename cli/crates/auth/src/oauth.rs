use std::collections::HashMap;
use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::time::Duration;

use base64::Engine as _;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use rand::TryRng;
use rand::rngs::SysRng;
use reqwest::header::ACCEPT;
use serde::Deserialize;
use sha2::{Digest, Sha256};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::time::timeout;
use url::Url;

use crate::error::AuthError;
use crate::store::{StoredAuth, UserInfo, now_unix, save_stored_auth};

pub const DEFAULT_ISSUER: &str = "https://clerk.acw.rest";
pub const DEFAULT_CLIENT_ID: &str = "YeMuH6EuDLqWwFaa";
pub const DEFAULT_SCOPES: &str = "profile email offline_access";
pub const DEFAULT_LOGIN_TIMEOUT: Duration = Duration::from_secs(300);

#[derive(Debug, Clone)]
pub struct AuthConfig {
    pub issuer: String,
    pub client_id: String,
    pub scopes: String,
}

impl Default for AuthConfig {
    fn default() -> Self {
        Self {
            issuer: std::env::var("ACW_CLERK_ISSUER")
                .ok()
                .filter(|value| !value.is_empty())
                .unwrap_or_else(|| DEFAULT_ISSUER.to_owned()),
            client_id: std::env::var("ACW_CLERK_CLIENT_ID")
                .ok()
                .filter(|value| !value.is_empty())
                .unwrap_or_else(|| DEFAULT_CLIENT_ID.to_owned()),
            scopes: std::env::var("ACW_CLERK_SCOPES")
                .ok()
                .filter(|value| !value.is_empty())
                .unwrap_or_else(|| DEFAULT_SCOPES.to_owned()),
        }
    }
}

impl AuthConfig {
    pub fn authorize_url(
        &self,
        redirect_uri: &str,
        state: &str,
        pkce: &Pkce,
    ) -> Result<Url, AuthError> {
        let mut url = Url::parse(&format!(
            "{}/oauth/authorize",
            self.issuer.trim_end_matches('/')
        ))?;
        url.query_pairs_mut()
            .append_pair("response_type", "code")
            .append_pair("client_id", &self.client_id)
            .append_pair("redirect_uri", redirect_uri)
            .append_pair("scope", &self.scopes)
            .append_pair("state", state)
            .append_pair("code_challenge", &pkce.challenge)
            .append_pair("code_challenge_method", "S256");
        Ok(url)
    }

    fn token_url(&self) -> String {
        format!("{}/oauth/token", self.issuer.trim_end_matches('/'))
    }

    fn userinfo_url(&self) -> String {
        format!("{}/oauth/userinfo", self.issuer.trim_end_matches('/'))
    }
}

#[derive(Debug, Clone)]
pub struct Pkce {
    pub verifier: String,
    pub challenge: String,
}

pub fn generate_pkce() -> Result<Pkce, AuthError> {
    let verifier = random_token(32)?;
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    Ok(Pkce {
        verifier,
        challenge,
    })
}

fn random_token(bytes: usize) -> Result<String, AuthError> {
    let mut buffer = vec![0u8; bytes];
    SysRng
        .try_fill_bytes(&mut buffer)
        .map_err(|error| AuthError::Random(error.to_string()))?;
    Ok(URL_SAFE_NO_PAD.encode(buffer))
}

pub struct LoginSession {
    listener: TcpListener,
    redirect_uri: String,
    state: String,
    pkce: Pkce,
    config: AuthConfig,
}

#[derive(Debug, Clone)]
pub struct LoginResult {
    pub auth: StoredAuth,
    pub user: Option<UserInfo>,
    pub stored_at: PathBuf,
}

#[derive(Debug, Deserialize)]
struct TokenResponse {
    access_token: String,
    #[serde(default)]
    token_type: Option<String>,
    #[serde(default)]
    expires_in: Option<u64>,
    #[serde(default)]
    refresh_token: Option<String>,
    #[serde(default)]
    scope: Option<String>,
    #[serde(default)]
    id_token: Option<String>,
}

pub async fn start_login(config: AuthConfig) -> Result<(LoginSession, Url), AuthError> {
    let listener = TcpListener::bind(("127.0.0.1", 0)).await?;
    let port = listener.local_addr()?.port();
    let redirect_uri = format!("http://127.0.0.1:{port}/callback");
    let state = random_token(16)?;
    let pkce = generate_pkce()?;
    let url = config.authorize_url(&redirect_uri, &state, &pkce)?;
    let session = LoginSession {
        listener,
        redirect_uri,
        state,
        pkce,
        config,
    };
    Ok((session, url))
}

impl LoginSession {
    pub async fn complete(self, wait: Duration) -> Result<LoginResult, AuthError> {
        let code = wait_for_callback(self.listener, &self.state, wait).await?;

        let http = reqwest::Client::builder()
            .user_agent(user_agent())
            .build()?;
        let token = exchange_code(
            &http,
            &self.config,
            &self.redirect_uri,
            &code,
            &self.pkce.verifier,
        )
        .await?;
        let user = fetch_userinfo(&http, &self.config, &token.access_token)
            .await
            .ok();

        let stored = StoredAuth {
            access_token: token.access_token,
            token_type: token.token_type.unwrap_or_else(|| "Bearer".to_owned()),
            expires_at: token
                .expires_in
                .map(|seconds| now_unix().saturating_add(seconds)),
            refresh_token: token.refresh_token,
            scope: token.scope,
            id_token: token.id_token,
            user: user.clone(),
            issuer: self.config.issuer.clone(),
            client_id: self.config.client_id.clone(),
        };
        let stored_at = save_stored_auth(&stored)?;

        Ok(LoginResult {
            auth: stored,
            user,
            stored_at,
        })
    }
}

pub async fn login(config: AuthConfig, open_browser: bool) -> Result<LoginResult, AuthError> {
    let (session, url) = start_login(config).await?;
    eprintln!("Open this URL to sign in:\n{url}\n");
    if open_browser {
        if let Err(error) = open_browser_url(url.as_str()) {
            eprintln!(
                "Could not open a browser automatically ({error}); open the URL above manually."
            );
        }
    }
    session.complete(DEFAULT_LOGIN_TIMEOUT).await
}

fn open_browser_url(url: &str) -> std::io::Result<()> {
    #[cfg(target_os = "macos")]
    let mut command = {
        let mut command = Command::new("open");
        command.arg(url);
        command
    };

    #[cfg(target_os = "windows")]
    let mut command = {
        let mut command = Command::new("cmd");
        command.args(["/C", "start", "", url]);
        command
    };

    #[cfg(all(not(target_os = "macos"), not(target_os = "windows")))]
    let mut command = {
        let mut command = Command::new("xdg-open");
        command.arg(url);
        command
    };

    command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()?;
    Ok(())
}

async fn wait_for_callback(
    listener: TcpListener,
    expected_state: &str,
    wait: Duration,
) -> Result<String, AuthError> {
    let result = timeout(wait, async {
        loop {
            let (mut stream, _) = listener.accept().await?;
            let mut buffer = vec![0u8; 8192];
            let read = stream.read(&mut buffer).await.unwrap_or(0);
            let request = String::from_utf8_lossy(&buffer[..read]);
            let Some(request_line) = request.lines().next() else {
                continue;
            };
            let mut parts = request_line.split_whitespace();
            let method = parts.next().unwrap_or_default();
            let target = parts.next().unwrap_or_default();

            if method != "GET" || !target.starts_with("/callback") {
                respond(&mut stream, 404, "Not found").await;
                continue;
            }

            let url = Url::parse(&format!("http://127.0.0.1{target}"))?;
            let params: HashMap<String, String> = url
                .query_pairs()
                .map(|(key, value)| (key.into_owned(), value.into_owned()))
                .collect();

            if let Some(error) = params.get("error") {
                let description = params
                    .get("error_description")
                    .map(String::as_str)
                    .unwrap_or_default();
                respond(&mut stream, 400, "Sign in failed. You can close this tab.").await;
                return Err(AuthError::OAuthDenied(format!("{error}: {description}")));
            }

            let Some(code) = params.get("code").cloned() else {
                respond(&mut stream, 400, "Missing authorization code.").await;
                return Err(AuthError::MissingCode);
            };

            let state = params.get("state").map(String::as_str).unwrap_or_default();
            if state != expected_state {
                respond(&mut stream, 400, "Invalid OAuth state.").await;
                return Err(AuthError::StateMismatch);
            }

            respond(
                &mut stream,
                200,
                "Signed in to acw. You can close this tab.",
            )
            .await;
            return Ok(code);
        }
    })
    .await;

    match result {
        Ok(inner) => inner,
        Err(_elapsed) => Err(AuthError::Timeout),
    }
}

async fn respond(stream: &mut TcpStream, status: u16, message: &str) {
    let reason = match status {
        200 => "OK",
        400 => "Bad Request",
        404 => "Not Found",
        _ => "Error",
    };
    let body = format!(
        "<!doctype html><html><head><meta charset=\"utf-8\"><title>acw</title></head><body><p>{message}</p></body></html>"
    );
    let response = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
        body.len()
    );
    let _ = stream.write_all(response.as_bytes()).await;
    let _ = stream.flush().await;
    let _ = stream.shutdown().await;
}

async fn exchange_code(
    http: &reqwest::Client,
    config: &AuthConfig,
    redirect_uri: &str,
    code: &str,
    verifier: &str,
) -> Result<TokenResponse, AuthError> {
    let response = http
        .post(config.token_url())
        .header(ACCEPT, "application/json")
        .form(&[
            ("grant_type", "authorization_code"),
            ("code", code),
            ("redirect_uri", redirect_uri),
            ("client_id", &config.client_id),
            ("code_verifier", verifier),
        ])
        .send()
        .await?;

    let status = response.status();
    if !status.is_success() {
        let body = response.text().await.unwrap_or_default();
        return Err(AuthError::TokenExchange {
            status: status.as_u16(),
            body,
        });
    }

    Ok(response.json::<TokenResponse>().await?)
}

async fn fetch_userinfo(
    http: &reqwest::Client,
    config: &AuthConfig,
    access_token: &str,
) -> Result<UserInfo, AuthError> {
    let response = http
        .get(config.userinfo_url())
        .bearer_auth(access_token)
        .header(ACCEPT, "application/json")
        .send()
        .await?;

    let status = response.status();
    if !status.is_success() {
        return Err(AuthError::UserInfo {
            status: status.as_u16(),
        });
    }

    Ok(response.json::<UserInfo>().await?)
}

fn user_agent() -> String {
    format!("acw-cli/{}", env!("CARGO_PKG_VERSION"))
}

#[derive(Debug, Clone)]
pub enum ClerkTokenVerification {
    Active {
        subject: String,
        scopes: Vec<String>,
    },
    Inactive,
}

pub async fn verify_access_token_with_clerk(
    secret_key: &str,
    access_token: &str,
) -> Result<ClerkTokenVerification, AuthError> {
    let clerk = clerk_rs::Clerk::from_secret_key(secret_key);
    let request = clerk_rs::models::VerifyOAuthAccessTokenRequest {
        access_token: Some(access_token.to_owned()),
        ..Default::default()
    };
    let response = clerk_rs::apis::o_auth_access_tokens_api::verify_o_auth_access_token(
        &clerk.config,
        request,
    )
    .await
    .map_err(|error| AuthError::Clerk(error.to_string()))?;

    if response.active && !response.expired {
        Ok(ClerkTokenVerification::Active {
            subject: response.subject,
            scopes: response.scopes,
        })
    } else {
        Ok(ClerkTokenVerification::Inactive)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pkce_challenge_is_sha256_of_verifier() {
        let pkce = generate_pkce().expect("pkce");
        assert_eq!(pkce.verifier.len(), 43);
        assert_eq!(pkce.challenge.len(), 43);
        let expected = URL_SAFE_NO_PAD.encode(Sha256::digest(pkce.verifier.as_bytes()));
        assert_eq!(pkce.challenge, expected);
        assert_ne!(pkce.verifier, pkce.challenge);
    }

    #[test]
    fn authorize_url_contains_required_oauth_parameters() {
        let config = AuthConfig::default();
        let pkce = generate_pkce().expect("pkce");
        let url = config
            .authorize_url("http://127.0.0.1:43123/callback", "state123", &pkce)
            .expect("url");
        assert_eq!(url.host_str(), Some("clerk.acw.rest"));
        assert_eq!(url.path(), "/oauth/authorize");
        let params: HashMap<String, String> = url.query_pairs().into_owned().collect();
        assert_eq!(
            params.get("response_type").map(String::as_str),
            Some("code")
        );
        assert_eq!(
            params.get("client_id").map(String::as_str),
            Some(DEFAULT_CLIENT_ID)
        );
        assert_eq!(
            params.get("redirect_uri").map(String::as_str),
            Some("http://127.0.0.1:43123/callback")
        );
        assert_eq!(
            params.get("scope").map(String::as_str),
            Some(DEFAULT_SCOPES)
        );
        assert_eq!(params.get("state").map(String::as_str), Some("state123"));
        assert_eq!(
            params.get("code_challenge").map(String::as_str),
            Some(pkce.challenge.as_str())
        );
        assert_eq!(
            params.get("code_challenge_method").map(String::as_str),
            Some("S256")
        );
    }
}
