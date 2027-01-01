use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use crate::error::AuthError;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct UserInfo {
    #[serde(default)]
    pub sub: Option<String>,
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub given_name: Option<String>,
    #[serde(default)]
    pub family_name: Option<String>,
    #[serde(default)]
    pub picture: Option<String>,
    #[serde(default)]
    pub preferred_username: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StoredAuth {
    pub access_token: String,
    pub token_type: String,
    #[serde(default)]
    pub expires_at: Option<u64>,
    #[serde(default)]
    pub refresh_token: Option<String>,
    #[serde(default)]
    pub scope: Option<String>,
    #[serde(default)]
    pub id_token: Option<String>,
    #[serde(default)]
    pub user: Option<UserInfo>,
    pub issuer: String,
    pub client_id: String,
}

impl StoredAuth {
    pub fn is_expired(&self) -> bool {
        self.expires_at
            .is_some_and(|expires_at| now_unix() + 30 >= expires_at)
    }

    pub fn display_name(&self) -> String {
        if let Some(user) = &self.user {
            if let Some(email) = user.email.as_deref().filter(|email| !email.is_empty()) {
                return email.to_owned();
            }
            if let Some(name) = user.name.as_deref().filter(|name| !name.is_empty()) {
                return name.to_owned();
            }
            if let Some(sub) = user.sub.as_deref().filter(|sub| !sub.is_empty()) {
                return sub.to_owned();
            }
        }
        "unknown user".to_owned()
    }
}

pub fn now_unix() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or_default()
}

pub fn auth_path() -> Result<PathBuf, AuthError> {
    if let Some(xdg) = std::env::var_os("XDG_CONFIG_HOME").filter(|value| !value.is_empty()) {
        return Ok(PathBuf::from(xdg).join("acw").join("auth.json"));
    }
    if let Some(home) = std::env::var_os("HOME").filter(|value| !value.is_empty()) {
        return Ok(PathBuf::from(home)
            .join(".config")
            .join("acw")
            .join("auth.json"));
    }
    Err(AuthError::NoConfigDir)
}

pub fn load_stored_auth() -> Result<Option<StoredAuth>, AuthError> {
    let path = auth_path()?;
    match fs::read(&path) {
        Ok(bytes) => Ok(Some(serde_json::from_slice(&bytes)?)),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(error.into()),
    }
}

pub fn save_stored_auth(auth: &StoredAuth) -> Result<PathBuf, AuthError> {
    let path = auth_path()?;
    let parent = path.parent().ok_or(AuthError::NoConfigDir)?;
    fs::create_dir_all(parent)?;

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(parent, fs::Permissions::from_mode(0o700))?;
    }

    let bytes = serde_json::to_vec_pretty(auth)?;
    let tmp_path = path.with_extension("json.tmp");

    let mut options = OpenOptions::new();
    options.create(true).truncate(true).write(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options.open(&tmp_path)?;
    file.write_all(&bytes)?;
    file.sync_all()?;
    drop(file);

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&tmp_path, fs::Permissions::from_mode(0o600))?;
    }

    fs::rename(&tmp_path, &path)?;
    Ok(path)
}

pub fn clear_stored_auth() -> Result<bool, AuthError> {
    let path = auth_path()?;
    match fs::remove_file(path) {
        Ok(()) => Ok(true),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(error) => Err(error.into()),
    }
}
