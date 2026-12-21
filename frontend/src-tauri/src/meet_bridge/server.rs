//! Minimal HTTP/1.1 listener on 127.0.0.1 for the browser extension.
//!
//! Only two JSON routes exist, so a small hand-written parser with strict size
//! and time limits avoids pulling in a web framework. Requests carrying a web
//! page `Origin` (or a foreign `Host`, e.g. DNS rebinding) are rejected, so
//! sites open in the browser cannot feed or probe the bridge.

use super::{ingest_report, ActivityReport, BRIDGE_PORT};
use log::{debug, info, warn};
use std::net::Ipv4Addr;
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

const MAX_HEADER_BYTES: usize = 16 * 1024;
const MAX_BODY_BYTES: usize = 256 * 1024;
const CONNECTION_TIMEOUT: Duration = Duration::from_secs(5);

struct Request {
    method: String,
    path: String,
    host: Option<String>,
    origin: Option<String>,
    body: Vec<u8>,
}

pub fn start_bridge_server() {
    tauri::async_runtime::spawn(async {
        let listener = match TcpListener::bind((Ipv4Addr::LOCALHOST, BRIDGE_PORT)).await {
            Ok(listener) => listener,
            Err(e) => {
                warn!("Meet bridge unavailable: cannot listen on 127.0.0.1:{} ({})", BRIDGE_PORT, e);
                return;
            }
        };
        info!("Meet bridge listening on 127.0.0.1:{}", BRIDGE_PORT);

        loop {
            match listener.accept().await {
                Ok((stream, _)) => {
                    tokio::spawn(async move {
                        if tokio::time::timeout(CONNECTION_TIMEOUT, handle(stream)).await.is_err() {
                            debug!("Meet bridge connection timed out");
                        }
                    });
                }
                Err(e) => {
                    warn!("Meet bridge accept failed: {}", e);
                    tokio::time::sleep(Duration::from_millis(200)).await;
                }
            }
        }
    });
}

async fn handle(mut stream: TcpStream) {
    let (status, body) = match read_request(&mut stream).await {
        Ok(request) => route(request),
        Err(status) => (status, error_body(status)),
    };
    let reason = match status {
        200 => "OK",
        400 => "Bad Request",
        403 => "Forbidden",
        404 => "Not Found",
        413 => "Payload Too Large",
        431 => "Request Header Fields Too Large",
        _ => "Error",
    };
    let response = format!(
        "HTTP/1.1 {} {}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        status,
        reason,
        body.len(),
        body
    );
    let _ = stream.write_all(response.as_bytes()).await;
    let _ = stream.shutdown().await;
}

fn route(request: Request) -> (u16, String) {
    if !is_trusted_caller(&request) {
        return (403, error_body(403));
    }

    match (request.method.as_str(), request.path.as_str()) {
        ("GET", "/v1/status") => {
            let recording = crate::audio::recording_commands::active_recording_time().is_some();
            let body = serde_json::json!({
                "app": "meetily",
                "version": env!("CARGO_PKG_VERSION"),
                "recording": recording,
            });
            (200, body.to_string())
        }
        ("POST", "/v1/speaker-activity") => match serde_json::from_slice::<ActivityReport>(&request.body) {
            Ok(report) => {
                let received = report.events.len();
                let accepted = ingest_report(report);
                debug!("Meet bridge accepted {}/{} speaking spans", accepted, received);
                let recording = crate::audio::recording_commands::active_recording_time().is_some();
                (200, serde_json::json!({ "accepted": accepted, "recording": recording }).to_string())
            }
            Err(_) => (400, error_body(400)),
        },
        _ => (404, error_body(404)),
    }
}

/// Browsers always attach `Origin` to cross-origin requests from web pages, so
/// only extension origins (or no origin) are accepted.
fn is_trusted_caller(request: &Request) -> bool {
    let host_ok = request.host.as_deref().map_or(true, |host| {
        host == format!("127.0.0.1:{}", BRIDGE_PORT) || host == format!("localhost:{}", BRIDGE_PORT)
    });
    let origin_ok = request.origin.as_deref().map_or(true, |origin| {
        origin.starts_with("chrome-extension://") || origin.starts_with("moz-extension://")
    });
    host_ok && origin_ok
}

fn error_body(status: u16) -> String {
    serde_json::json!({ "error": status }).to_string()
}

async fn read_request(stream: &mut TcpStream) -> Result<Request, u16> {
    let mut buffer = Vec::with_capacity(4096);
    let mut chunk = [0u8; 4096];

    let header_end = loop {
        if let Some(pos) = find_header_end(&buffer) {
            break pos;
        }
        if buffer.len() > MAX_HEADER_BYTES {
            return Err(431);
        }
        let read = stream.read(&mut chunk).await.map_err(|_| 400u16)?;
        if read == 0 {
            return Err(400);
        }
        buffer.extend_from_slice(&chunk[..read]);
    };

    let head = std::str::from_utf8(&buffer[..header_end]).map_err(|_| 400u16)?;
    let mut lines = head.split("\r\n");
    let mut request_line = lines.next().ok_or(400u16)?.split_whitespace();
    let method = request_line.next().ok_or(400u16)?.to_string();
    let path = request_line.next().ok_or(400u16)?.to_string();

    let mut host = None;
    let mut origin = None;
    let mut content_length = 0usize;
    for line in lines {
        let Some((name, value)) = line.split_once(':') else { continue };
        let value = value.trim();
        match name.trim().to_ascii_lowercase().as_str() {
            "host" => host = Some(value.to_string()),
            "origin" => origin = Some(value.to_string()),
            "content-length" => content_length = value.parse().map_err(|_| 400u16)?,
            _ => {}
        }
    }
    if content_length > MAX_BODY_BYTES {
        return Err(413);
    }

    let mut body = buffer[header_end + 4..].to_vec();
    while body.len() < content_length {
        let read = stream.read(&mut chunk).await.map_err(|_| 400u16)?;
        if read == 0 {
            return Err(400);
        }
        body.extend_from_slice(&chunk[..read]);
    }
    body.truncate(content_length);

    Ok(Request { method, path, host, origin, body })
}

fn find_header_end(buffer: &[u8]) -> Option<usize> {
    buffer.windows(4).position(|w| w == b"\r\n\r\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn request(host: Option<&str>, origin: Option<&str>) -> Request {
        Request {
            method: "GET".to_string(),
            path: "/v1/status".to_string(),
            host: host.map(str::to_string),
            origin: origin.map(str::to_string),
            body: Vec::new(),
        }
    }

    #[test]
    fn accepts_extension_and_rejects_web_origins() {
        let host = Some("127.0.0.1:47811");
        assert!(is_trusted_caller(&request(host, Some("chrome-extension://abcdef"))));
        assert!(is_trusted_caller(&request(host, None)));
        assert!(!is_trusted_caller(&request(host, Some("https://evil.example"))));
        assert!(!is_trusted_caller(&request(Some("evil.example:47811"), None)));
    }
}
