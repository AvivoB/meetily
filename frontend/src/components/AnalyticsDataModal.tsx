'use client';

import React from 'react';
import { X, Info, Shield } from 'lucide-react';

interface AnalyticsDataModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirmDisable: () => void;
}

export default function AnalyticsDataModal({ isOpen, onClose, onConfirmDisable }: AnalyticsDataModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200">
          <div className="flex items-center gap-3">
            <Shield className="w-6 h-6 text-blue-600" />
            <h2 className="text-xl font-semibold text-gray-900">Données collectées par les statistiques</h2>
          </div>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 space-y-6">
          {/* Privacy Notice */}
          <div className="bg-green-50 border border-green-200 rounded-lg p-4">
            <div className="flex items-start gap-3">
              <Info className="w-5 h-5 text-green-600 mt-0.5 flex-shrink-0" />
              <div className="text-sm text-green-800">
                <p className="font-semibold mb-1">Votre vie privée est protégée</p>
                <p>Les statistiques sont désactivées par défaut. Si vous les activez, nous collectons <strong>uniquement des données d’utilisation anonymes</strong>. Aucun contenu de réunion, nom, chemin de fichier ni information personnelle n’est jamais collecté.</p>
              </div>
            </div>
          </div>

          {/* Data Categories */}
          <div className="space-y-4">
            <h3 className="text-lg font-semibold text-gray-900">Données collectées lorsque les statistiques sont activées :</h3>

            {/* Model Preferences */}
            <div className="border border-gray-200 rounded-lg p-4">
              <h4 className="font-semibold text-gray-900 mb-2">1. Préférences de modèles</h4>
              <ul className="text-sm text-gray-700 space-y-1 ml-4">
                <li>• Modèle de transcription (ex. : « Whisper large-v3 », « Parakeet »)</li>
                <li>• Modèle de résumé (ex. : « Llama 3.2 », « Claude Sonnet »)</li>
                <li>• Fournisseur du modèle (ex. : « Local », « Ollama », « OpenRouter »)</li>
              </ul>
              <p className="text-xs text-gray-500 mt-2 italic">Nous aide à comprendre quels modèles les utilisateurs préfèrent</p>
            </div>

            {/* Meeting Metrics */}
            <div className="border border-gray-200 rounded-lg p-4">
              <h4 className="font-semibold text-gray-900 mb-2">2. Mesures anonymes sur les réunions</h4>
              <ul className="text-sm text-gray-700 space-y-1 ml-4">
                <li>• Durée d’enregistrement (ex. : « 125 secondes »)</li>
                <li>• Durée des pauses (ex. : « 5 secondes »)</li>
                <li>• Nombre de segments de transcription</li>
                <li>• Nombre de segments audio traités</li>
              </ul>
              <p className="text-xs text-gray-500 mt-2 italic">Nous aide à optimiser les performances et à comprendre les usages</p>
            </div>

            {/* Device Types */}
            <div className="border border-gray-200 rounded-lg p-4">
              <h4 className="font-semibold text-gray-900 mb-2">3. Types de périphériques (pas leurs noms)</h4>
              <ul className="text-sm text-gray-700 space-y-1 ml-4">
                <li>• Type de microphone : « Bluetooth », « Wired » (filaire) ou « Unknown » (inconnu)</li>
                <li>• Type d’audio système : « Bluetooth », « Wired » (filaire) ou « Unknown » (inconnu)</li>
              </ul>
              <p className="text-xs text-gray-500 mt-2 italic">Nous aide à améliorer la compatibilité, SANS les noms réels des périphériques</p>
            </div>

            {/* Usage Patterns */}
            <div className="border border-gray-200 rounded-lg p-4">
              <h4 className="font-semibold text-gray-900 mb-2">4. Utilisation de l’app</h4>
              <ul className="text-sm text-gray-700 space-y-1 ml-4">
                <li>• Événements de démarrage/arrêt de l’app</li>
                <li>• Durée des sessions</li>
                <li>• Utilisation des fonctionnalités (ex. : « paramètres modifiés »)</li>
                <li>• Survenue d’erreurs (nous aide à corriger les bugs)</li>
              </ul>
              <p className="text-xs text-gray-500 mt-2 italic">Nous aide à améliorer l’expérience utilisateur</p>
            </div>

            {/* Platform Info */}
            <div className="border border-gray-200 rounded-lg p-4">
              <h4 className="font-semibold text-gray-900 mb-2">5. Informations sur la plateforme</h4>
              <ul className="text-sm text-gray-700 space-y-1 ml-4">
                <li>• Système d’exploitation (ex. : « macOS », « Windows »)</li>
                <li>• Version de l’app (incluse automatiquement dans tous les événements)</li>
                <li>• Architecture (ex. : « x86_64 », « aarch64 »)</li>
              </ul>
              <p className="text-xs text-gray-500 mt-2 italic">Nous aide à prioriser la prise en charge des plateformes</p>
            </div>
          </div>

          {/* What We DON'T Collect */}
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <h4 className="font-semibold text-red-900 mb-2">Ce que nous NE collectons PAS :</h4>
            <ul className="text-sm text-red-800 space-y-1 ml-4">
              <li>• ❌ Noms ou titres des réunions</li>
              <li>• ❌ Noms de fichiers, chemins de fichiers ou dossiers de réunions</li>
              <li>• ❌ Transcriptions ou contenu des réunions</li>
              <li>• ❌ Enregistrements audio</li>
              <li>• ❌ Noms des périphériques (uniquement leur type : Bluetooth/filaire)</li>
              <li>• ❌ Informations personnelles</li>
              <li>• ❌ Toute donnée permettant de vous identifier</li>
            </ul>
          </div>

          {/* Example Event */}
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-4">
            <h4 className="font-semibold text-gray-900 mb-2">Exemple d’événement :</h4>
            <pre className="text-xs text-gray-700 overflow-x-auto">
              {`{
  "event": "meeting_ended",
  "app_version": "0.4.1",
  "transcription_provider": "parakeet",
  "transcription_model": "parakeet-tdt-0.6b-v3-int8",
  "summary_provider": "ollama",
  "summary_model": "llama3.2:latest",
  "total_duration_seconds": "125.5",
  "microphone_device_type": "Wired",
  "system_audio_device_type": "Bluetooth",
  "chunks_processed": "150",
  "had_fatal_error": "false"
}`}
            </pre>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between gap-4 p-6 border-t border-gray-200 bg-gray-50">
          <button
            onClick={onClose}
            className="px-4 py-2 text-gray-700 bg-white border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
          >
            Garder les statistiques activées
          </button>
          <button
            onClick={onConfirmDisable}
            className="px-4 py-2 text-white bg-red-600 rounded-md hover:bg-red-700 transition-colors"
          >
            Confirmer : désactiver les statistiques
          </button>
        </div>
      </div>
    </div>
  );
}
