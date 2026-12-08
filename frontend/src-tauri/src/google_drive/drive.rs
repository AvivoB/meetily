use anyhow::{bail, Context, Result};
use serde::de::DeserializeOwned;
use serde::Deserialize;
use serde_json::json;

use super::auth::http_client;

const DRIVE_FILES_URL: &str = "https://www.googleapis.com/drive/v3/files";
const DRIVE_ABOUT_URL: &str = "https://www.googleapis.com/drive/v3/about";
const DRIVE_UPLOAD_URL: &str = "https://www.googleapis.com/upload/drive/v3/files";

const FOLDER_MIME_TYPE: &str = "application/vnd.google-apps.folder";
const GOOGLE_DOC_MIME_TYPE: &str = "application/vnd.google-apps.document";

/// Folder (in My Drive) that receives every exported meeting.
const EXPORT_FOLDER_NAME: &str = "Meetily";

/// Drive rejects multipart uploads above 5 MB; a meeting export is far below that.
const MAX_MULTIPART_UPLOAD_BYTES: usize = 5 * 1024 * 1024;

#[derive(Debug, thiserror::Error)]
#[error("Google Drive a refusé l'accès. Reconnectez votre compte dans Paramètres → Intégrations.")]
pub(crate) struct Unauthorized;

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct DriveFile {
    pub id: String,
    pub web_view_link: Option<String>,
}

#[derive(Debug, Deserialize)]
struct DriveFileList {
    #[serde(default)]
    files: Vec<DriveFile>,
}

#[derive(Debug, Deserialize)]
struct AboutResponse {
    user: Option<AboutUser>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AboutUser {
    email_address: Option<String>,
}

#[derive(Debug, Deserialize)]
struct DriveErrorResponse {
    error: DriveErrorBody,
}

#[derive(Debug, Deserialize)]
struct DriveErrorBody {
    message: String,
}

/// Email of the connected Google account.
pub(crate) async fn fetch_account_email(access_token: &str) -> Result<Option<String>> {
    let response = http_client()
        .get(DRIVE_ABOUT_URL)
        .bearer_auth(access_token)
        .query(&[("fields", "user(emailAddress)")])
        .send()
        .await
        .context("Impossible de joindre Google Drive")?;

    let about: AboutResponse = parse_response(response, "lecture du compte").await?;
    Ok(about.user.and_then(|user| user.email_address))
}

/// Uploads an HTML document and lets Drive convert it into a native Google Doc
/// inside the Meetily folder.
pub(crate) async fn create_google_doc_from_html(access_token: &str, title: &str, html: &str) -> Result<DriveFile> {
    if html.len() > MAX_MULTIPART_UPLOAD_BYTES {
        bail!(
            "Le document est trop volumineux pour être exporté ({} Mo, maximum 5 Mo).",
            html.len() / (1024 * 1024)
        );
    }

    let folder_id = find_or_create_export_folder(access_token).await?;
    let metadata = json!({
        "name": title,
        "mimeType": GOOGLE_DOC_MIME_TYPE,
        "parents": [folder_id],
    });

    let boundary = format!("meetily-{}", uuid::Uuid::new_v4().simple());
    let mut body = Vec::with_capacity(html.len() + 512);
    body.extend_from_slice(
        format!(
            "--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{metadata}\r\n\
             --{boundary}\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n"
        )
        .as_bytes(),
    );
    body.extend_from_slice(html.as_bytes());
    body.extend_from_slice(format!("\r\n--{boundary}--\r\n").as_bytes());

    let response = http_client()
        .post(DRIVE_UPLOAD_URL)
        .bearer_auth(access_token)
        .query(&[("uploadType", "multipart"), ("fields", "id,webViewLink")])
        .header(
            reqwest::header::CONTENT_TYPE,
            format!("multipart/related; boundary={boundary}"),
        )
        .body(body)
        .send()
        .await
        .context("Impossible de joindre Google Drive")?;

    parse_response(response, "création du Google Doc").await
}

/// With the `drive.file` scope, the search only sees folders Meetily created itself.
async fn find_or_create_export_folder(access_token: &str) -> Result<String> {
    let client = http_client();
    let query = format!(
        "name = '{}' and mimeType = '{}' and trashed = false",
        EXPORT_FOLDER_NAME, FOLDER_MIME_TYPE
    );

    let response = client
        .get(DRIVE_FILES_URL)
        .bearer_auth(access_token)
        .query(&[
            ("q", query.as_str()),
            ("spaces", "drive"),
            ("fields", "files(id)"),
            ("pageSize", "1"),
        ])
        .send()
        .await
        .context("Impossible de joindre Google Drive")?;

    let existing: DriveFileList = parse_response(response, "recherche du dossier Meetily").await?;
    if let Some(folder) = existing.files.into_iter().next() {
        return Ok(folder.id);
    }

    let response = client
        .post(DRIVE_FILES_URL)
        .bearer_auth(access_token)
        .query(&[("fields", "id")])
        .json(&json!({
            "name": EXPORT_FOLDER_NAME,
            "mimeType": FOLDER_MIME_TYPE,
        }))
        .send()
        .await
        .context("Impossible de joindre Google Drive")?;

    let folder: DriveFile = parse_response(response, "création du dossier Meetily").await?;
    Ok(folder.id)
}

async fn parse_response<T: DeserializeOwned>(response: reqwest::Response, action: &str) -> Result<T> {
    let status = response.status();
    if status == reqwest::StatusCode::UNAUTHORIZED {
        return Err(Unauthorized.into());
    }

    let body = response
        .text()
        .await
        .with_context(|| format!("Impossible de lire la réponse de Google Drive ({})", action))?;

    if !status.is_success() {
        // Surfaces actionable messages such as "Google Drive API has not been used in project …".
        let message = serde_json::from_str::<DriveErrorResponse>(&body)
            .map(|error| error.error.message)
            .unwrap_or(body);
        bail!("Erreur Google Drive ({}, HTTP {}) : {}", action, status.as_u16(), message);
    }

    serde_json::from_str(&body).with_context(|| format!("Réponse inattendue de Google Drive ({})", action))
}
