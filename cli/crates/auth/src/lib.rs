//! Authentication for the `acw` CLI.

mod error;
mod oauth;
mod store;

pub use clerk_rs;
pub use error::AuthError;
pub use oauth::{
    AuthConfig, ClerkTokenVerification, DEFAULT_CLIENT_ID, DEFAULT_ISSUER, DEFAULT_LOGIN_TIMEOUT,
    DEFAULT_SCOPES, LoginResult, LoginSession, Pkce, generate_pkce, login, start_login,
    verify_access_token_with_clerk,
};
pub use store::{
    StoredAuth, UserInfo, auth_path, clear_stored_auth, load_stored_auth, now_unix,
    save_stored_auth,
};
