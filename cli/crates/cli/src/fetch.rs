use anyhow::{Context, Result, bail};
use aws_sdk_s3::Client;
use aws_sdk_s3::config::{BehaviorVersion, Credentials, Region};
use tokio::io::AsyncWriteExt;

use crate::api::{self, StorageCredentials};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FetchSettings {
    pub bucket: String,
    pub endpoint: String,
    pub access_key_id: String,
    pub secret_access_key: String,
    pub session_token: Option<String>,
}

impl FetchSettings {
    pub fn from_credentials(credentials: StorageCredentials) -> Self {
        Self {
            bucket: credentials.bucket,
            endpoint: credentials.endpoint,
            access_key_id: credentials.access_key_id,
            secret_access_key: credentials.secret_access_key,
            session_token: credentials.session_token,
        }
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

    let access_token = api::stored_access_token()?;
    let credentials = api::fetch_storage_credentials(&access_token).await?;
    let settings = FetchSettings::from_credentials(credentials);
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

    #[test]
    fn builds_settings_from_api_credentials() {
        let settings = FetchSettings::from_credentials(StorageCredentials {
            bucket: "build-objects".to_owned(),
            endpoint: "https://t3.storage.dev".to_owned(),
            region: "auto".to_owned(),
            access_key_id: "AK".to_owned(),
            secret_access_key: "SK".to_owned(),
            session_token: Some("SESSION".to_owned()),
        });
        assert_eq!(
            settings,
            FetchSettings {
                bucket: "build-objects".to_owned(),
                endpoint: "https://t3.storage.dev".to_owned(),
                access_key_id: "AK".to_owned(),
                secret_access_key: "SK".to_owned(),
                session_token: Some("SESSION".to_owned()),
            }
        );
    }
}
