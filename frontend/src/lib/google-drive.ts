import { invoke } from '@tauri-apps/api/core';

export interface GoogleDriveStatus {
  /** An OAuth client (custom or built-in) is available */
  clientConfigured: boolean;
  usesBuiltinClient: boolean;
  /** Client ID saved in Settings (null when using the built-in client) */
  clientId: string | null;
  hasClientSecret: boolean;
  connected: boolean;
  accountEmail: string | null;
}

export interface GoogleDocExportResult {
  fileId: string;
  url: string;
}

/** `not_connected`: the user must (re)connect in Settings → Intégrations */
export type GoogleDriveErrorCode = 'not_connected' | 'cancelled' | 'error';

export interface GoogleDriveError {
  code: GoogleDriveErrorCode;
  message: string;
}

export function toGoogleDriveError(error: unknown): GoogleDriveError {
  if (error && typeof error === 'object' && 'code' in error && 'message' in error) {
    const { code, message } = error as { code: unknown; message: unknown };
    if ((code === 'not_connected' || code === 'cancelled' || code === 'error') && typeof message === 'string') {
      return { code, message };
    }
  }
  return {
    code: 'error',
    message: error instanceof Error ? error.message : String(error),
  };
}

export function getGoogleDriveStatus(): Promise<GoogleDriveStatus> {
  return invoke<GoogleDriveStatus>('google_drive_get_status');
}

export function saveGoogleDriveClientConfig(clientId: string, clientSecret: string | null): Promise<GoogleDriveStatus> {
  return invoke<GoogleDriveStatus>('google_drive_save_client_config', { clientId, clientSecret });
}

/** Opens Google's consent screen in the browser and resolves once the user has signed in. */
export function connectGoogleDrive(): Promise<GoogleDriveStatus> {
  return invoke<GoogleDriveStatus>('google_drive_connect');
}

export function cancelGoogleDriveConnect(): Promise<void> {
  return invoke<void>('google_drive_cancel_connect');
}

export function disconnectGoogleDrive(): Promise<GoogleDriveStatus> {
  return invoke<GoogleDriveStatus>('google_drive_disconnect');
}

/** Creates a Google Doc (converted from HTML) in the "Meetily" Drive folder. */
export function exportGoogleDoc(title: string, html: string): Promise<GoogleDocExportResult> {
  return invoke<GoogleDocExportResult>('google_drive_export_google_doc', { title, html });
}
