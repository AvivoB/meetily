//! Google Drive integration: exports meetings as native Google Docs.
//!
//! Authentication uses the OAuth 2.0 flow for installed apps (loopback redirect + PKCE)
//! with the `drive.file` scope, so Meetily can only see the files it creates.

mod auth;
pub mod commands;
mod drive;
