use anyhow::Context;
use chrono::Utc;
use log::{info as log_info, warn as log_warn};
use serde::Serialize;
use tauri::{AppHandle, Runtime};

use super::auth::{self, AuthError, GoogleDriveConfig};
use super::drive;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleDriveStatus {
    /// An OAuth client (custom or built-in) is available
    pub client_configured: bool,
    pub uses_builtin_client: bool,
    /// Client ID configured in Settings (None when using the built-in client)
    pub client_id: Option<String>,
    pub has_client_secret: bool,
    pub connected: bool,
    pub account_email: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GoogleDocExportResult {
    pub file_id: String,
    pub url: String,
}

/// Error returned to the frontend.
/// `code` is `not_connected` (user must connect in Settings), `cancelled` or `error`.
#[derive(Debug, Serialize)]
pub struct GoogleDriveCommandError {
    code: &'static str,
    message: String,
}

impl From<anyhow::Error> for GoogleDriveCommandError {
    fn from(error: anyhow::Error) -> Self {
        let code = match error.downcast_ref::<AuthError>() {
            Some(AuthError::Cancelled) => "cancelled",
            Some(_) => "not_connected",
            None if error.is::<drive::Unauthorized>() => "not_connected",
            None => "error",
        };
        Self {
            code,
            message: format!("{:#}", error),
        }
    }
}

type CommandResult<T> = Result<T, GoogleDriveCommandError>;

fn status_from(config: &GoogleDriveConfig) -> GoogleDriveStatus {
    let custom_client_id = config
        .client_id
        .clone()
        .filter(|client_id| !client_id.trim().is_empty());

    GoogleDriveStatus {
        client_configured: config.credentials().is_some(),
        uses_builtin_client: custom_client_id.is_none() && auth::has_builtin_client(),
        client_id: custom_client_id,
        has_client_secret: config.client_secret.is_some(),
        connected: config.refresh_token.is_some(),
        account_email: config.account_email.clone(),
    }
}

#[tauri::command]
pub async fn google_drive_get_status<R: Runtime>(app: AppHandle<R>) -> CommandResult<GoogleDriveStatus> {
    Ok(status_from(&auth::load_config(&app)?))
}

/// Saves a custom OAuth client. An empty client ID reverts to the built-in client.
/// An empty secret keeps the saved one as long as the client ID is unchanged.
#[tauri::command]
pub async fn google_drive_save_client_config<R: Runtime>(
    app: AppHandle<R>,
    client_id: String,
    client_secret: Option<String>,
) -> CommandResult<GoogleDriveStatus> {
    let client_id = client_id.trim().to_string();
    let client_secret = client_secret
        .map(|secret| secret.trim().to_string())
        .filter(|secret| !secret.is_empty());

    let config = auth::update_config(&app, move |config| {
        let previous_client_id = config.credentials().map(|credentials| credentials.client_id);

        if client_id.is_empty() {
            config.client_id = None;
            config.client_secret = None;
        } else {
            if config.client_id.as_deref() != Some(client_id.as_str()) {
                config.client_secret = None;
            }
            config.client_id = Some(client_id);
            if let Some(secret) = client_secret {
                config.client_secret = Some(secret);
            }
        }

        // Tokens are bound to the OAuth client that issued them.
        if config.credentials().map(|credentials| credentials.client_id) != previous_client_id {
            config.clear_session();
        }
    })
    .await?;

    log_info!("Google Drive OAuth client configuration saved");
    Ok(status_from(&config))
}

/// Runs the browser sign-in and stores the resulting session.
#[tauri::command]
pub async fn google_drive_connect<R: Runtime>(app: AppHandle<R>) -> CommandResult<GoogleDriveStatus> {
    Ok(connect(&app).await?)
}

async fn connect<R: Runtime>(app: &AppHandle<R>) -> anyhow::Result<GoogleDriveStatus> {
    let credentials = auth::load_config(app)?
        .credentials()
        .ok_or(AuthError::ClientNotConfigured)?;

    log_info!("Starting Google Drive sign-in");
    let tokens = auth::authorize(&credentials).await?;
    let refresh_token = tokens
        .refresh_token
        .context("Google n'a pas renvoyé de jeton d'actualisation. Réessayez la connexion.")?;

    let account_email = match drive::fetch_account_email(&tokens.access_token).await {
        Ok(email) => email,
        Err(e) => {
            log_warn!("Could not read Google account email: {:#}", e);
            None
        }
    };

    let access_token = tokens.access_token;
    let expires_at = Utc::now().timestamp() + tokens.expires_in;
    let config = auth::update_config(app, move |config| {
        config.refresh_token = Some(refresh_token);
        config.access_token = Some(access_token);
        config.access_token_expires_at = Some(expires_at);
        config.account_email = account_email;
    })
    .await?;

    log_info!("Google Drive connected");
    Ok(status_from(&config))
}

#[tauri::command]
pub async fn google_drive_cancel_connect() -> CommandResult<()> {
    if auth::cancel_pending_auth() {
        log_info!("Google Drive sign-in cancelled");
    }
    Ok(())
}

/// Forgets the session locally and revokes it on Google's side (best effort).
#[tauri::command]
pub async fn google_drive_disconnect<R: Runtime>(app: AppHandle<R>) -> CommandResult<GoogleDriveStatus> {
    let previous = auth::load_config(&app)?;
    let config = auth::update_config(&app, GoogleDriveConfig::clear_session).await?;

    if let Some(token) = previous.refresh_token.or(previous.access_token) {
        if let Err(e) = auth::revoke_token(&token).await {
            log_warn!("Failed to revoke Google Drive token: {:#}", e);
        }
    }

    log_info!("Google Drive disconnected");
    Ok(status_from(&config))
}

/// Creates a Google Doc from the HTML rendered by the frontend and returns its URL.
#[tauri::command]
pub async fn google_drive_export_google_doc<R: Runtime>(
    app: AppHandle<R>,
    title: String,
    html: String,
) -> CommandResult<GoogleDocExportResult> {
    Ok(export_google_doc(&app, &title, &html).await?)
}

async fn export_google_doc<R: Runtime>(
    app: &AppHandle<R>,
    title: &str,
    html: &str,
) -> anyhow::Result<GoogleDocExportResult> {
    let title = match title.trim() {
        "" => "Réunion Meetily",
        trimmed => trimmed,
    };
    log_info!("Exporting meeting to Google Docs ({} bytes of HTML)", html.len());

    let access_token = auth::valid_access_token(app).await?;
    let file = match drive::create_google_doc_from_html(&access_token, title, html).await {
        Err(e) if e.is::<drive::Unauthorized>() => {
            // The cached token was revoked or expired early: refresh once and retry.
            auth::invalidate_access_token(app).await?;
            let access_token = auth::valid_access_token(app).await?;
            drive::create_google_doc_from_html(&access_token, title, html).await?
        }
        result => result?,
    };

    log_info!("Meeting exported to Google Docs: {}", file.id);
    let url = file
        .web_view_link
        .unwrap_or_else(|| format!("https://docs.google.com/document/d/{}/edit", file.id));

    Ok(GoogleDocExportResult { file_id: file.id, url })
}
