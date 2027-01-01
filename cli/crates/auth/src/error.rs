use thiserror::Error;

#[derive(Debug, Error)]
pub enum AuthError {
    #[error("OAuth login was denied: {0}")]
    OAuthDenied(String),
    #[error("OAuth callback did not include an authorization code")]
    MissingCode,
    #[error("OAuth state mismatch")]
    StateMismatch,
    #[error("timed out waiting for the OAuth callback")]
    Timeout,
    #[error("token exchange failed ({status}): {body}")]
    TokenExchange { status: u16, body: String },
    #[error("userinfo request failed ({status})")]
    UserInfo { status: u16 },
    #[error("could not gather OS randomness: {0}")]
    Random(String),
    #[error("could not determine a config directory for credentials")]
    NoConfigDir,
    #[error("credential storage error: {0}")]
    Storage(String),
    #[error("HTTP error: {0}")]
    Http(#[from] reqwest::Error),
    #[error("URL error: {0}")]
    Url(#[from] url::ParseError),
    #[error("I/O error: {0}")]
    Io(#[from] std::io::Error),
    #[error("could not serialize credentials: {0}")]
    Serialize(#[from] serde_json::Error),
    #[error("Clerk request failed: {0}")]
    Clerk(String),
}
