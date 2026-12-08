"use client"

import { useEffect, useState } from "react"
import { toast } from "sonner"
import { ChevronDown, ChevronRight, Cloud, Loader2 } from "lucide-react"
import { Button } from "./ui/button"
import { Input } from "./ui/input"
import { Label } from "./ui/label"
import {
  GoogleDriveStatus,
  cancelGoogleDriveConnect,
  connectGoogleDrive,
  disconnectGoogleDrive,
  getGoogleDriveStatus,
  saveGoogleDriveClientConfig,
  toGoogleDriveError,
} from "@/lib/google-drive"

export function GoogleDriveSettings() {
  const [status, setStatus] = useState<GoogleDriveStatus | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);
  const [isSavingClient, setIsSavingClient] = useState(false);
  const [showClientConfig, setShowClientConfig] = useState(false);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');

  const applyStatus = (next: GoogleDriveStatus) => {
    setStatus(next);
    setClientId(next.clientId ?? '');
    setClientSecret('');
  };

  useEffect(() => {
    getGoogleDriveStatus()
      .then((loaded) => {
        applyStatus(loaded);
        if (!loaded.clientConfigured) setShowClientConfig(true);
      })
      .catch((error) => {
        console.error('Failed to load Google Drive status:', error);
        toast.error('Impossible de charger la configuration Google Drive', {
          description: toGoogleDriveError(error).message,
        });
      });
  }, []);

  const handleConnect = async () => {
    setIsConnecting(true);
    try {
      const connected = await connectGoogleDrive();
      applyStatus(connected);
      toast.success('Google Drive connecté', {
        description: connected.accountEmail ?? undefined,
      });
    } catch (error) {
      const driveError = toGoogleDriveError(error);
      if (driveError.code !== 'cancelled') {
        console.error('Google Drive connection failed:', error);
        toast.error('Connexion à Google Drive impossible', { description: driveError.message });
      }
    } finally {
      setIsConnecting(false);
    }
  };

  const handleCancelConnect = async () => {
    try {
      await cancelGoogleDriveConnect();
    } catch (error) {
      console.error('Failed to cancel Google Drive connection:', error);
    }
  };

  const handleDisconnect = async () => {
    setIsDisconnecting(true);
    try {
      applyStatus(await disconnectGoogleDrive());
      toast.success('Google Drive déconnecté');
    } catch (error) {
      console.error('Google Drive disconnection failed:', error);
      toast.error('Impossible de déconnecter Google Drive', { description: toGoogleDriveError(error).message });
    } finally {
      setIsDisconnecting(false);
    }
  };

  const handleSaveClient = async () => {
    const wasConnected = status?.connected ?? false;
    setIsSavingClient(true);
    try {
      const saved = await saveGoogleDriveClientConfig(clientId, clientSecret.trim() || null);
      applyStatus(saved);
      toast.success('Client OAuth enregistré', {
        description: wasConnected && !saved.connected
          ? 'Le client a changé : reconnectez votre compte Google.'
          : undefined,
      });
    } catch (error) {
      console.error('Failed to save Google OAuth client:', error);
      toast.error('Impossible d’enregistrer le client OAuth', { description: toGoogleDriveError(error).message });
    } finally {
      setIsSavingClient(false);
    }
  };

  const isConnected = status?.connected ?? false;

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <div className="flex items-start justify-between gap-6">
          <div className="flex-1">
            <div className="flex items-center gap-2 mb-2">
              <Cloud className="h-5 w-5 text-gray-600" />
              <h3 className="text-lg font-semibold text-gray-900">Google Drive</h3>
              {isConnected && (
                <span className="px-2 py-0.5 text-xs font-medium bg-green-100 text-green-800 rounded-full">
                  Connecté
                </span>
              )}
            </div>
            <p className="text-sm text-gray-600">
              Exportez vos réunions (résumé et transcription) en Google Docs, dans un dossier « Meetily » de votre Drive.
              Meetily n’a accès qu’aux fichiers qu’il crée.
            </p>
            {isConnected && (
              <p className="mt-3 text-sm text-gray-700">
                Compte : <span className="font-medium text-gray-900">{status?.accountEmail ?? 'compte Google'}</span>
              </p>
            )}
            {isConnecting && (
              <p className="mt-3 text-sm text-blue-700">
                Finalisez la connexion dans la fenêtre de votre navigateur…
              </p>
            )}
          </div>

          <div className="flex-shrink-0">
            {isConnected ? (
              <Button variant="outline" onClick={handleDisconnect} disabled={isDisconnecting}>
                {isDisconnecting && <Loader2 className="animate-spin" />}
                Déconnecter
              </Button>
            ) : isConnecting ? (
              <Button variant="outline" onClick={handleCancelConnect}>
                <Loader2 className="animate-spin" />
                Annuler
              </Button>
            ) : (
              <Button
                onClick={handleConnect}
                disabled={!status?.clientConfigured}
                title={status?.clientConfigured ? undefined : 'Configurez d’abord un client OAuth Google'}
              >
                Connecter
              </Button>
            )}
          </div>
        </div>

        <div className="mt-6 border-t border-gray-100 pt-4">
          <button
            type="button"
            onClick={() => setShowClientConfig((open) => !open)}
            className="flex items-center gap-1 text-sm font-medium text-gray-700 hover:text-gray-900"
          >
            {showClientConfig ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            Client OAuth Google
          </button>

          {showClientConfig && (
            <div className="mt-4 space-y-4">
              <p className="text-sm text-gray-600">
                {status?.usesBuiltinClient
                  ? 'Le client OAuth intégré à Meetily est utilisé. Renseignez le vôtre pour le remplacer.'
                  : 'Dans Google Cloud Console, activez l’API Google Drive puis créez un ID client OAuth de type « Application de bureau ». Collez ses identifiants ci-dessous.'}
              </p>
              <div className="space-y-2">
                <Label htmlFor="google-oauth-client-id">ID client</Label>
                <Input
                  id="google-oauth-client-id"
                  value={clientId}
                  onChange={(event) => setClientId(event.target.value)}
                  placeholder="xxxxxxxx.apps.googleusercontent.com"
                  autoComplete="off"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="google-oauth-client-secret">Code secret du client</Label>
                <Input
                  id="google-oauth-client-secret"
                  type="password"
                  value={clientSecret}
                  onChange={(event) => setClientSecret(event.target.value)}
                  placeholder={status?.hasClientSecret ? '•••••••• (enregistré)' : 'GOCSPX-…'}
                  autoComplete="off"
                />
              </div>
              <div className="flex justify-end">
                <Button onClick={handleSaveClient} disabled={isSavingClient}>
                  {isSavingClient && <Loader2 className="animate-spin" />}
                  Enregistrer
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
