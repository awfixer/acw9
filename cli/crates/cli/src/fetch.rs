use std::env;

use anyhow::{Context, Result, anyhow, bail};
use aws_sdk_s3::Client;
use aws_sdk_s3::config::{BehaviorVersion, Credentials, Region};
use tokio::io::AsyncWriteExt;

pub const DEFAULT_BUCKET: &str = "build-objects";
pub const DEFAULT_ENDPOINT: &str = "https://t3.storage.dev";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FetchSettings {
    pub bucket: String,
    pub endpoint: String,
    pub access_key_id: String,
    pub secret_access_key: String,
    pub session_token: Option<String>,
}

impl FetchSettings {
    pub fn from_env() -> Result<Self> {
        let access_key_id = env::var("TIGRIS_STORAGE_ACCESS_KEY_ID")
            .or_else(|_| env::var("AWS_ACCESS_KEY_ID"))
            .map_err(|_| {
                anyhow!(
                    "missing Tigris credentials: set TIGRIS_STORAGE_ACCESS_KEY_ID and TIGRIS_STORAGE_SECRET_ACCESS_KEY"
                )
            })?;
        let secret_access_key = env::var("TIGRIS_STORAGE_SECRET_ACCESS_KEY")
            .or_else(|_| env::var("AWS_SECRET_ACCESS_KEY"))
            .map_err(|_| {
                anyhow!(
                    "missing Tigris credentials: set TIGRIS_STORAGE_ACCESS_KEY_ID and TIGRIS_STORAGE_SECRET_ACCESS_KEY"
                )
            })?;
        let session_token = env::var("TIGRIS_STORAGE_SESSION_TOKEN")
            .ok()
            .filter(|value| !value.is_empty())
            .or_else(|| {
                env::var("AWS_SESSION_TOKEN")
                    .ok()
                    .filter(|value| !value.is_empty())
            });
        let bucket = env::var("TIGRIS_STORAGE_BUCKET")
            .ok()
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| DEFAULT_BUCKET.to_owned());
        let endpoint = env::var("TIGRIS_STORAGE_ENDPOINT")
            .ok()
            .filter(|value| !value.is_empty())
            .unwrap_or_else(|| DEFAULT_ENDPOINT.to_owned());

        Ok(Self {
            bucket,
            endpoint,
            access_key_id,
            secret_access_key,
            session_token,
        })
    }
}

pub fn resolve_key(key: &str) -> String {
    let key = key.trim_start_matches('/');
    match key {
        "test/girl" => "test/girl.jpg".to_owned(),
        other => other.to_owned(),
    }
}

fn build_client(settings: &FetchSettings) -> Client {
    let credentials = Credentials::new(
        settings.access_key_id.clone(),
        settings.secret_access_key.clone(),
        settings.session_token.clone(),
        None,
        "acw",
    );
    let config = aws_sdk_s3::Config::builder()
        .behavior_version(BehaviorVersion::latest())
        .region(Region::new("auto"))
        .endpoint_url(settings.endpoint.clone())
        .credentials_provider(credentials)
        .force_path_style(false)
        .build();
    Client::from_conf(config)
}

pub async fn fetch_to_stdout(raw_key: &str) -> Result<()> {
    let key = resolve_key(raw_key);
    if key.is_empty() {
        bail!("object key is required");
    }

    let settings = FetchSettings::from_env()?;
    let client = build_client(&settings);
    let response = client
        .get_object()
        .bucket(&settings.bucket)
        .key(&key)
        .send()
        .await
        .with_context(|| {
            format!(
                "failed to fetch s3://{}/{} from {}",
                settings.bucket, key, settings.endpoint
            )
        })?;
    let bytes = response
        .body
        .collect()
        .await
        .with_context(|| format!("failed to read response body for {key}"))?
        .into_bytes();

    let mut stdout = tokio::io::stdout();
    stdout
        .write_all(&bytes)
        .await
        .context("failed to write object to stdout")?;
    stdout.flush().await.context("failed to flush stdout")?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aliases_test_girl_to_jpg() {
        assert_eq!(resolve_key("test/girl"), "test/girl.jpg");
        assert_eq!(resolve_key("/test/girl"), "test/girl.jpg");
        assert_eq!(resolve_key("test/girl.jpg"), "test/girl.jpg");
        assert_eq!(resolve_key("other/key.bin"), "other/key.bin");
    }
}
