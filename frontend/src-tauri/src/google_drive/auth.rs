use anyhow::{anyhow, bail, Context, Result};
use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use chrono::Utc;
use log::warn as log_warn;
use rand::{distributions::Alphanumeric, Rng};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex as StdMutex;
use std::time::Duration;
use tauri::{AppHandle, Runtime};
use tauri_plugin_store::StoreExt;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio_util::sync::CancellationToken;
use url::Url;

const STORE_FILE: &str = "google_drive.json";
const STORE_KEY: &str = "config";

const AUTH_URL: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const REVOKE_URL: &str = "https://oauth2.googleapis.com/revoke";
/// Only grants access to files created by Meetily (non-sensitive scope, no Google review needed).
const DRIVE_FILE_SCOPE: &str = "https://www.googleapis.com/auth/drive.file";

/// How long we wait for the user to finish signing in in the browser.
const AUTH_TIMEOUT: Duration = Duration::from_secs(300);
/// Refresh access tokens slightly before Google expires them.
const TOKEN_EXPIRY_MARGIN_SECS: i64 = 60;

/// Optional OAuth client baked in at build time, so end users don't need their own Google Cloud project.
/// A client configured in Settings always takes precedence.
const BUILTIN_CLIENT_ID: Option<&str> = option_env!("MEETILY_GOOGLE_CLIENT_ID");
const BUILTIN_CLIENT_SECRET: Option<&str> = option_env!("MEETILY_GOOGLE_CLIENT_SECRET");

/// Serializes token refreshes and config writes so concurrent exports don't race.
static CONFIG_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// Browser sign-in currently waiting for its redirect, if any.
static PENDING_AUTH: StdMutex<Option<(u64, CancellationToken)>> = StdMutex::new(None);
static NEXT_AUTH_ID: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, thiserror::Error)]
pub(crate) enum AuthError {
    #[error("Aucun client OAuth Google n'est configuré. Renseignez-le dans Paramètres → Intégrations.")]
    ClientNotConfigured,
    #[error("Google Drive n'est pas connecté. Connectez votre compte dans Paramètres → Intégrations.")]
    NotConnected,
    #[error("Votre session Google Drive a expiré ou a été révoquée. Reconnectez votre compte dans Paramètres → Intégrations.")]
    ReauthRequired,
    #[error("Connexion à Google annulée.")]
    Cancelled,
}

/// Persisted Google Drive settings and OAuth session (stored in `google_drive.json`).
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub(crate) struct GoogleDriveConfig {
    pub client_id: Option<String>,
    pub client_secret: Option<String>,
    pub refresh_token: Option<String>,
    pub access_token: Option<String>,
    /// Unix timestamp (seconds)
    pub access_token_expires_at: Option<i64>,
    pub account_email: Option<String>,
}

pub(crate) struct ClientCredentials {
    pub client_id: String,
    pub client_secret: Option<String>,
}

impl GoogleDriveConfig {
    /// OAuth client to use: the one configured in Settings, otherwise the built-in one.
    pub fn credentials(&self) -> Option<ClientCredentials> {
        let custom_id = self.client_id.as_deref().map(str::trim).filter(|id| !id.is_empty());
        if let Some(client_id) = custom_id {
            return Some(ClientCredentials {
                client_id: client_id.to_string(),
                client_secret: self.client_secret.clone(),
            });
        }

        BUILTIN_CLIENT_ID
            .filter(|id| !id.is_empty())
            .map(|client_id| ClientCredentials {
                client_id: client_id.to_string(),
                client_secret: BUILTIN_CLIENT_SECRET.map(str::to_string),
            })
    }

    pub fn clear_session(&mut self) {
        self.refresh_token = None;
        self.access_token = None;
        self.access_token_expires_at = None;
        self.account_email = None;
    }
}

pub(crate) fn has_builtin_client() -> bool {
    BUILTIN_CLIENT_ID.is_some_and(|id| !id.is_empty())
}

#[derive(Debug, Deserialize)]
pub(crate) struct TokenResponse {
    pub access_token: String,
    pub expires_in: i64,
    pub refresh_token: Option<String>,
}

#[derive(Debug, Deserialize)]
struct OAuthErrorResponse {
    error: String,
    error_description: Option<String>,
}

pub(crate) fn http_client() -> reqwest::Client {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new())
}

// ===== Config persistence =====

pub(crate) fn load_config<R: Runtime>(app: &AppHandle<R>) -> Result<GoogleDriveConfig> {
    let store = app
        .store(STORE_FILE)
        .map_err(|e| anyhow!("Failed to access Google Drive store: {}", e))?;

    let config = match store.get(STORE_KEY) {
        Some(value) => serde_json::from_value::<GoogleDriveConfig>(value.clone()).unwrap_or_else(|e| {
            log_warn!("Failed to deserialize Google Drive config: {}, using defaults", e);
            GoogleDriveConfig::default()
        }),
        None => GoogleDriveConfig::default(),
    };

    Ok(config)
}

fn save_config<R: Runtime>(app: &AppHandle<R>, config: &GoogleDriveConfig) -> Result<()> {
    let store = app
        .store(STORE_FILE)
        .map_err(|e| anyhow!("Failed to access Google Drive store: {}", e))?;

    let value = serde_json::to_value(config).context("Failed to serialize Google Drive config")?;
    store.set(STORE_KEY, value);
    store
        .save()
        .map_err(|e| anyhow!("Failed to save Google Drive store to disk: {}", e))?;

    Ok(())
}

/// Load, modify and persist the config while holding the config lock.
pub(crate) async fn update_config<R: Runtime>(
    app: &AppHandle<R>,
    apply: impl FnOnce(&mut GoogleDriveConfig),
) -> Result<GoogleDriveConfig> {
    let _guard = CONFIG_LOCK.lock().await;
    let mut config = load_config(app)?;
    apply(&mut config);
    save_config(app, &config)?;
    Ok(config)
}

// ===== Access tokens =====

/// Returns a usable access token, refreshing it with the stored refresh token when needed.
pub(crate) async fn valid_access_token<R: Runtime>(app: &AppHandle<R>) -> Result<String> {
    let _guard = CONFIG_LOCK.lock().await;
    let mut config = load_config(app)?;
    let refresh_token = config.refresh_token.clone().ok_or(AuthError::NotConnected)?;

    let now = Utc::now().timestamp();
    if let (Some(token), Some(expires_at)) = (config.access_token.as_ref(), config.access_token_expires_at) {
        if expires_at - TOKEN_EXPIRY_MARGIN_SECS > now {
            return Ok(token.clone());
        }
    }

    let credentials = config.credentials().ok_or(AuthError::ClientNotConfigured)?;
    match refresh_access_token(&credentials, &refresh_token).await {
        Ok(tokens) => {
            config.access_token = Some(tokens.access_token.clone());
            config.access_token_expires_at = Some(now + tokens.expires_in);
            if let Some(rotated) = tokens.refresh_token {
                config.refresh_token = Some(rotated);
            }
            save_config(app, &config)?;
            Ok(tokens.access_token)
        }
        Err(e) => {
            if matches!(e.downcast_ref::<AuthError>(), Some(AuthError::ReauthRequired)) {
                config.clear_session();
                save_config(app, &config)?;
            }
            Err(e)
        }
    }
}

/// Forget the cached access token so the next call refreshes it.
pub(crate) async fn invalidate_access_token<R: Runtime>(app: &AppHandle<R>) -> Result<()> {
    update_config(app, |config| {
        config.access_token = None;
        config.access_token_expires_at = None;
    })
    .await
    .map(|_| ())
}

async fn refresh_access_token(credentials: &ClientCredentials, refresh_token: &str) -> Result<TokenResponse> {
    let mut form = vec![
        ("grant_type", "refresh_token"),
        ("refresh_token", refresh_token),
        ("client_id", credentials.client_id.as_str()),
    ];
    if let Some(secret) = credentials.client_secret.as_deref() {
        form.push(("client_secret", secret));
    }
    request_tokens(&form).await
}

async fn exchange_code(
    credentials: &ClientCredentials,
    code: &str,
    verifier: &str,
    redirect_uri: &str,
) -> Result<TokenResponse> {
    let mut form = vec![
        ("grant_type", "authorization_code"),
        ("code", code),
        ("code_verifier", verifier),
        ("redirect_uri", redirect_uri),
        ("client_id", credentials.client_id.as_str()),
    ];
    if let Some(secret) = credentials.client_secret.as_deref() {
        form.push(("client_secret", secret));
    }
    request_tokens(&form).await
}

async fn request_tokens(form: &[(&str, &str)]) -> Result<TokenResponse> {
    let response = http_client()
        .post(TOKEN_URL)
        .form(form)
        .send()
        .await
        .context("Impossible de joindre le serveur d'authentification Google")?;

    let status = response.status();
    let body = response.text().await.unwrap_or_default();

    if !status.is_success() {
        if let Ok(error) = serde_json::from_str::<OAuthErrorResponse>(&body) {
            if error.error == "invalid_grant" {
                return Err(AuthError::ReauthRequired.into());
            }
            bail!(
                "Erreur d'authentification Google ({}) : {}",
                error.error,
                error.error_description.unwrap_or_default()
            );
        }
        bail!("Erreur d'authentification Google (HTTP {}) : {}", status.as_u16(), body);
    }

    serde_json::from_str(&body).context("Réponse inattendue du serveur d'authentification Google")
}

/// Best-effort revocation of a token on Google's side.
pub(crate) async fn revoke_token(token: &str) -> Result<()> {
    let response = http_client()
        .post(REVOKE_URL)
        .form(&[("token", token)])
        .send()
        .await
        .context("Failed to reach Google token revocation endpoint")?;

    if !response.status().is_success() {
        bail!("Google token revocation failed with HTTP {}", response.status().as_u16());
    }
    Ok(())
}

// ===== Browser sign-in (loopback redirect + PKCE) =====

/// Opens Google's consent screen in the browser and waits for the redirect on a local port.
pub(crate) async fn authorize(credentials: &ClientCredentials) -> Result<TokenResponse> {
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .context("Impossible de démarrer le serveur local de connexion Google")?;
    let port = listener
        .local_addr()
        .context("Impossible de lire le port du serveur local de connexion Google")?
        .port();
    let redirect_uri = format!("http://127.0.0.1:{}", port);

    let verifier = random_token(64);
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let state = random_token(32);

    let auth_url = Url::parse_with_params(
        AUTH_URL,
        &[
            ("client_id", credentials.client_id.as_str()),
            ("redirect_uri", redirect_uri.as_str()),
            ("response_type", "code"),
            ("scope", DRIVE_FILE_SCOPE),
            ("code_challenge", challenge.as_str()),
            ("code_challenge_method", "S256"),
            ("state", state.as_str()),
            // Needed to receive a refresh token, including when the user already granted access.
            ("access_type", "offline"),
            ("prompt", "consent"),
        ],
    )
    .context("Failed to build Google authorization URL")?;

    let (auth_id, cancellation) = begin_pending_auth();
    if let Err(e) = open_in_browser(auth_url.as_str()) {
        end_pending_auth(auth_id);
        return Err(e);
    }

    let outcome = tokio::select! {
        result = wait_for_redirect(&listener, &state) => result,
        _ = cancellation.cancelled() => Err(anyhow::Error::from(AuthError::Cancelled)),
        _ = tokio::time::sleep(AUTH_TIMEOUT) => Err(anyhow!("Délai dépassé : la connexion à Google n'a pas été finalisée dans le navigateur.")),
    };
    end_pending_auth(auth_id);

    let code = outcome?;
    exchange_code(credentials, &code, &verifier, &redirect_uri).await
}

/// Cancels the browser sign-in in progress. Returns whether one was pending.
pub(crate) fn cancel_pending_auth() -> bool {
    let pending = PENDING_AUTH.lock().unwrap_or_else(|e| e.into_inner()).take();
    match pending {
        Some((_, cancellation)) => {
            cancellation.cancel();
            true
        }
        None => false,
    }
}

/// Registers a new sign-in, cancelling any previous one still waiting for its redirect.
fn begin_pending_auth() -> (u64, CancellationToken) {
    let id = NEXT_AUTH_ID.fetch_add(1, Ordering::SeqCst);
    let cancellation = CancellationToken::new();
    let mut pending = PENDING_AUTH.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((_, previous)) = pending.replace((id, cancellation.clone())) {
        previous.cancel();
    }
    (id, cancellation)
}

fn end_pending_auth(id: u64) {
    let mut pending = PENDING_AUTH.lock().unwrap_or_else(|e| e.into_inner());
    if matches!(pending.as_ref(), Some((current, _)) if *current == id) {
        *pending = None;
    }
}

async fn wait_for_redirect(listener: &TcpListener, expected_state: &str) -> Result<String> {
    loop {
        let (mut stream, _) = listener
            .accept()
            .await
            .context("Failed to accept Google sign-in redirect")?;

        let target = match tokio::time::timeout(Duration::from_secs(5), read_request_target(&mut stream)).await {
            Ok(Ok(target)) => target,
            _ => {
                respond(&mut stream, "400 Bad Request", "").await;
                continue;
            }
        };

        let Ok(url) = Url::parse(&format!("http://127.0.0.1{}", target)) else {
            respond(&mut stream, "400 Bad Request", "").await;
            continue;
        };
        let params: HashMap<String, String> = url.query_pairs().into_owned().collect();

        // Browsers also request things like /favicon.ico: ignore anything that isn't our redirect.
        if !params.contains_key("code") && !params.contains_key("error") {
            respond(&mut stream, "404 Not Found", "").await;
            continue;
        }
        if params.get("state").map(String::as_str) != Some(expected_state) {
            respond(&mut stream, "400 Bad Request", "").await;
            continue;
        }

        if let Some(error) = params.get("error") {
            respond(
                &mut stream,
                "200 OK",
                &callback_page("Connexion refusée", "Meetily n'a pas été autorisé à accéder à Google Drive. Vous pouvez fermer cet onglet."),
            )
            .await;
            if error == "access_denied" {
                return Err(AuthError::Cancelled.into());
            }
            bail!("Google a refusé la connexion : {}", error);
        }

        respond(
            &mut stream,
            "200 OK",
            &callback_page("Meetily est connecté à Google Drive", "Vous pouvez fermer cet onglet et revenir dans Meetily."),
        )
        .await;
        return Ok(params["code"].clone());
    }
}

/// Reads the request headers and returns the request target of a `GET` request.
async fn read_request_target(stream: &mut TcpStream) -> Result<String> {
    let mut buffer = Vec::with_capacity(1024);
    let mut chunk = [0u8; 1024];
    loop {
        let read = stream.read(&mut chunk).await?;
        if read == 0 {
            break;
        }
        buffer.extend_from_slice(&chunk[..read]);
        if buffer.windows(4).any(|window| window == b"\r\n\r\n") || buffer.len() > 16 * 1024 {
            break;
        }
    }

    let request = String::from_utf8_lossy(&buffer);
    let mut request_line = request.lines().next().unwrap_or_default().split_whitespace();
    match (request_line.next(), request_line.next()) {
        (Some("GET"), Some(target)) => Ok(target.to_string()),
        _ => bail!("Unexpected request on Google sign-in redirect listener"),
    }
}

async fn respond(stream: &mut TcpStream, status: &str, body: &str) {
    let response = format!(
        "HTTP/1.1 {}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        status,
        body.len(),
        body
    );
    let _ = stream.write_all(response.as_bytes()).await;
    let _ = stream.shutdown().await;
}

fn callback_page(title: &str, message: &str) -> String {
    format!(
        "<!DOCTYPE html><html lang=\"fr\"><head><meta charset=\"utf-8\"><title>Meetily</title></head>\
         <body style=\"font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;background:#f9fafb\">\
         <div style=\"text-align:center\"><h1 style=\"font-size:20px;color:#111827\">{}</h1><p style=\"color:#4b5563\">{}</p></div></body></html>",
        title, message
    )
}

fn random_token(length: usize) -> String {
    rand::thread_rng()
        .sample_iter(&Alphanumeric)
        .take(length)
        .map(char::from)
        .collect()
}

/// Opens a URL in the default browser. Avoids `cmd /C start` on Windows, which splits URLs on `&`.
fn open_in_browser(url: &str) -> Result<()> {
    use std::process::Command;

    let result = if cfg!(target_os = "windows") {
        Command::new("rundll32").args(["url.dll,FileProtocolHandler", url]).spawn()
    } else if cfg!(target_os = "macos") {
        Command::new("open").arg(url).spawn()
    } else {
        Command::new("xdg-open").arg(url).spawn()
    };

    result
        .map(|_| ())
        .context("Impossible d'ouvrir le navigateur pour la connexion Google")
}
