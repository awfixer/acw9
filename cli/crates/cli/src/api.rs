use std::env;

use acw_auth::load_stored_auth;
use anyhow::{Context, Result, bail};
use reqwest::header::ACCEPT;
use serde::Deserialize;

pub const DEFAULT_API_URL: &str = "https://api.acw.rest";

#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
pub struct SubscriptionStatus {
    #[serde(default)]
    pub user_id: Option<String>,
    pub active: bool,
    pub status: String,
    #[serde(default)]
    pub plan: Option<String>,
    #[serde(default)]
    pub plan_name: Option<String>,
    #[serde(default)]
    pub period_end: Option<u64>,
}

#[derive(Debug, Clone, Deserialize, PartialEq, Eq)]
pub struct StorageCredentials {
    pub bucket: String,
    pub endpoint: String,
    #[serde(default = "default_region")]
    pub region: String,
    pub access_key_id: String,
    pub secret_access_key: String,
    #[serde(default)]
    pub session_token: Option<String>,
}

#[derive(Debug, Deserialize)]
struct ApiErrorBody {
    #[serde(default)]
    error: Option<String>,
    #[serde(default)]
    message: Option<String>,
}

fn default_region() -> String {
    "auto".to_owned()
}

fn normalize_base_url(value: Option<&str>) -> String {
    value
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(|value| value.trim_end_matches('/').to_owned())
        .unwrap_or_else(|| DEFAULT_API_URL.to_owned())
}

pub fn api_base_url() -> String {
    normalize_base_url(env::var("ACW_API_URL").ok().as_deref())
}

pub fn stored_access_token() -> Result<String> {
    match load_stored_auth()? {
        Some(auth) if auth.is_expired() => {
            bail!("stored credentials have expired; run `acw auth login` again")
        }
        Some(auth) => Ok(auth.access_token),
        None => bail!("not signed in; run `acw auth login`"),
    }
}

fn http_client() -> Result<reqwest::Client> {
    Ok(reqwest::Client::builder()
        .user_agent(format!("acw-cli/{}", env!("CARGO_PKG_VERSION")))
        .build()?)
}

async fn check_response(response: reqwest::Response) -> Result<reqwest::Response> {
    let status = response.status();
    if status.is_success() {
        return Ok(response);
    }

    let body = response.text().await.unwrap_or_default();
    let parsed = serde_json::from_str::<ApiErrorBody>(&body).ok();
    let message = parsed
        .as_ref()
        .and_then(|body| body.message.as_deref())
        .filter(|message| !message.is_empty());
    let code = parsed
        .as_ref()
        .and_then(|body| body.error.as_deref())
        .filter(|code| !code.is_empty());

    match status {
        reqwest::StatusCode::UNAUTHORIZED => bail!(
            "ACW API rejected the stored credentials ({}); run `acw auth login` again",
            message.or(code).unwrap_or("unauthorized")
        ),
        reqwest::StatusCode::FORBIDDEN
        | reqwest::StatusCode::PAYMENT_REQUIRED
        | reqwest::StatusCode::SERVICE_UNAVAILABLE => {
            bail!(
                "{}",
                message.or(code).unwrap_or("ACW API denied this request")
            )
        }
        other => bail!(
            "ACW API request failed ({other}): {}",
            message.or(code).unwrap_or(&body)
        ),
    }
}

async fn fetch_subscription_with(base_url: &str, access_token: &str) -> Result<SubscriptionStatus> {
    let response = http_client()?
        .get(format!("{base_url}/v1/subscription"))
        .bearer_auth(access_token)
        .header(ACCEPT, "application/json")
        .send()
        .await
        .context("failed to reach the ACW API")?;
    let response = check_response(response).await?;
    response
        .json::<SubscriptionStatus>()
        .await
        .context("invalid ACW API subscription response")
}

pub async fn fetch_subscription(access_token: &str) -> Result<SubscriptionStatus> {
    fetch_subscription_with(&api_base_url(), access_token).await
}

async fn fetch_storage_credentials_with(
    base_url: &str,
    access_token: &str,
) -> Result<StorageCredentials> {
    let response = http_client()?
        .post(format!("{base_url}/v1/storage/credentials"))
        .bearer_auth(access_token)
        .header(ACCEPT, "application/json")
        .send()
        .await
        .context("failed to reach the ACW API")?;
    let response = check_response(response).await?;
    response
        .json::<StorageCredentials>()
        .await
        .context("invalid ACW API storage credentials response")
}

pub async fn fetch_storage_credentials(access_token: &str) -> Result<StorageCredentials> {
    fetch_storage_credentials_with(&api_base_url(), access_token).await
}

pub fn format_subscription(status: &SubscriptionStatus) -> String {
    if status.active {
        match (status.plan_name.as_deref(), status.plan.as_deref()) {
            (Some(name), Some(slug)) if name != slug => format!("active ({name}, {slug})"),
            (Some(name), _) => format!("active ({name})"),
            (None, Some(slug)) => format!("active ({slug})"),
            (None, None) => "active".to_owned(),
        }
    } else if status.status == "none" {
        "inactive (no subscription)".to_owned()
    } else {
        format!("inactive ({})", status.status)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;
    use tokio::task::JoinHandle;

    async fn spawn_stub(status: &str, body: &str) -> (String, JoinHandle<String>) {
        let listener = TcpListener::bind(("127.0.0.1", 0)).await.expect("bind");
        let addr = listener.local_addr().expect("addr");
        let status = status.to_owned();
        let body = body.to_owned();
        let handle = tokio::spawn(async move {
            let (mut stream, _) = listener.accept().await.expect("accept");
            let mut buffer = vec![0u8; 8192];
            let read = stream.read(&mut buffer).await.expect("read");
            let request = String::from_utf8_lossy(&buffer[..read]).into_owned();
            let response = format!(
                "HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
            stream.write_all(response.as_bytes()).await.expect("write");
            let _ = stream.shutdown().await;
            request
        });
        (format!("http://{addr}"), handle)
    }

    #[test]
    fn normalizes_base_urls() {
        assert_eq!(normalize_base_url(None), DEFAULT_API_URL);
        assert_eq!(normalize_base_url(Some("")), DEFAULT_API_URL);
        assert_eq!(normalize_base_url(Some("  ")), DEFAULT_API_URL);
        assert_eq!(
            normalize_base_url(Some(" http://127.0.0.1:3000/ ")),
            "http://127.0.0.1:3000"
        );
    }

    #[tokio::test]
    async fn subscription_sends_bearer_token_and_parses_status() {
        let (base, handle) = spawn_stub(
            "200 OK",
            r#"{"user_id":"user_1","active":true,"status":"active","plan":"free_user","plan_name":"Free","period_end":1900000000000}"#,
        )
        .await;

        let status = fetch_subscription_with(&base, "token-123")
            .await
            .expect("subscription");

        assert_eq!(
            status,
            SubscriptionStatus {
                user_id: Some("user_1".to_owned()),
                active: true,
                status: "active".to_owned(),
                plan: Some("free_user".to_owned()),
                plan_name: Some("Free".to_owned()),
                period_end: Some(1_900_000_000_000),
            }
        );
        let request = handle.await.expect("request");
        assert!(request.starts_with("GET /v1/subscription HTTP/1.1"));
        assert!(
            request
                .to_lowercase()
                .contains("authorization: bearer token-123")
        );
    }

    #[tokio::test]
    async fn unauthorized_subscription_tells_user_to_login() {
        let (base, handle) = spawn_stub(
            "401 Unauthorized",
            r#"{"error":"unauthorized","message":"Invalid or expired OAuth access token"}"#,
        )
        .await;

        let error = fetch_subscription_with(&base, "token-123")
            .await
            .expect_err("error");
        assert!(error.to_string().contains("acw auth login"));
        handle.await.expect("request");
    }

    #[tokio::test]
    async fn storage_credentials_uses_post_and_parses_credentials() {
        let (base, handle) = spawn_stub(
            "200 OK",
            r#"{"bucket":"build-objects","endpoint":"https://t3.storage.dev","region":"auto","access_key_id":"AK","secret_access_key":"SK","session_token":"SESSION"}"#,
        )
        .await;

        let credentials = fetch_storage_credentials_with(&base, "token-123")
            .await
            .expect("credentials");

        assert_eq!(
            credentials,
            StorageCredentials {
                bucket: "build-objects".to_owned(),
                endpoint: "https://t3.storage.dev".to_owned(),
                region: "auto".to_owned(),
                access_key_id: "AK".to_owned(),
                secret_access_key: "SK".to_owned(),
                session_token: Some("SESSION".to_owned()),
            }
        );
        let request = handle.await.expect("request");
        assert!(request.starts_with("POST /v1/storage/credentials HTTP/1.1"));
        assert!(
            request
                .to_lowercase()
                .contains("authorization: bearer token-123")
        );
    }

    #[tokio::test]
    async fn subscription_required_message_is_surfaced() {
        let (base, handle) = spawn_stub(
            "403 Forbidden",
            r#"{"error":"subscription_required","message":"An active subscription is required to access build objects"}"#,
        )
        .await;

        let error = fetch_storage_credentials_with(&base, "token-123")
            .await
            .expect_err("error");
        assert!(
            error
                .to_string()
                .contains("An active subscription is required")
        );
        handle.await.expect("request");
    }

    #[tokio::test]
    async fn unavailable_api_is_reported() {
        let (base, handle) = spawn_stub(
            "503 Service Unavailable",
            r#"{"error":"subscription_unavailable","message":"Subscription service is unavailable"}"#,
        )
        .await;

        let error = fetch_subscription_with(&base, "token-123")
            .await
            .expect_err("error");
        assert_eq!(error.to_string(), "Subscription service is unavailable");
        handle.await.expect("request");
    }

    #[test]
    fn formats_subscription_status() {
        let base = SubscriptionStatus {
            user_id: None,
            active: true,
            status: "active".to_owned(),
            plan: Some("free_user".to_owned()),
            plan_name: Some("Free".to_owned()),
            period_end: None,
        };
        assert_eq!(format_subscription(&base), "active (Free, free_user)");

        assert_eq!(
            format_subscription(&SubscriptionStatus {
                active: true,
                plan_name: Some("Free".to_owned()),
                plan: None,
                ..base.clone()
            }),
            "active (Free)"
        );
        assert_eq!(
            format_subscription(&SubscriptionStatus {
                active: true,
                plan_name: None,
                plan: Some("pro".to_owned()),
                ..base.clone()
            }),
            "active (pro)"
        );
        assert_eq!(
            format_subscription(&SubscriptionStatus {
                active: true,
                plan_name: None,
                plan: None,
                ..base.clone()
            }),
            "active"
        );
        assert_eq!(
            format_subscription(&SubscriptionStatus {
                active: false,
                status: "none".to_owned(),
                plan: None,
                plan_name: None,
                ..base.clone()
            }),
            "inactive (no subscription)"
        );
        assert_eq!(
            format_subscription(&SubscriptionStatus {
                active: false,
                status: "past_due".to_owned(),
                ..base.clone()
            }),
            "inactive (past_due)"
        );
    }
}
