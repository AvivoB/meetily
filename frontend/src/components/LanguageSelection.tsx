import React, { useState, useEffect } from 'react';
import { Globe } from 'lucide-react';
import Analytics from '@/lib/analytics';
import { toast } from 'sonner';
import { useConfig } from '@/contexts/ConfigContext';

export interface Language {
  code: string;
  name: string;
}

// ISO 639-1 language codes supported by Whisper
const LANGUAGES: Language[] = [
  { code: 'auto', name: 'Détection automatique (langue d’origine)' },
  { code: 'auto-translate', name: 'Détection automatique (traduire en anglais)' },
  { code: 'en', name: 'Anglais' },
  { code: 'zh', name: 'Chinois' },
  { code: 'de', name: 'Allemand' },
  { code: 'es', name: 'Espagnol' },
  { code: 'ru', name: 'Russe' },
  { code: 'ko', name: 'Coréen' },
  { code: 'fr', name: 'Français' },
  { code: 'ja', name: 'Japonais' },
  { code: 'pt', name: 'Portugais' },
  { code: 'tr', name: 'Turc' },
  { code: 'pl', name: 'Polonais' },
  { code: 'ca', name: 'Catalan' },
  { code: 'nl', name: 'Néerlandais' },
  { code: 'ar', name: 'Arabe' },
  { code: 'sv', name: 'Suédois' },
  { code: 'it', name: 'Italien' },
  { code: 'id', name: 'Indonésien' },
  { code: 'hi', name: 'Hindi' },
  { code: 'fi', name: 'Finnois' },
  { code: 'vi', name: 'Vietnamien' },
  { code: 'he', name: 'Hébreu' },
  { code: 'uk', name: 'Ukrainien' },
  { code: 'el', name: 'Grec' },
  { code: 'ms', name: 'Malais' },
  { code: 'cs', name: 'Tchèque' },
  { code: 'ro', name: 'Roumain' },
  { code: 'da', name: 'Danois' },
  { code: 'hu', name: 'Hongrois' },
  { code: 'ta', name: 'Tamoul' },
  { code: 'no', name: 'Norvégien' },
  { code: 'th', name: 'Thaï' },
  { code: 'ur', name: 'Ourdou' },
  { code: 'hr', name: 'Croate' },
  { code: 'bg', name: 'Bulgare' },
  { code: 'lt', name: 'Lituanien' },
  { code: 'la', name: 'Latin' },
  { code: 'mi', name: 'Maori' },
  { code: 'ml', name: 'Malayalam' },
  { code: 'cy', name: 'Gallois' },
  { code: 'sk', name: 'Slovaque' },
  { code: 'te', name: 'Télougou' },
  { code: 'fa', name: 'Persan' },
  { code: 'lv', name: 'Letton' },
  { code: 'bn', name: 'Bengali' },
  { code: 'sr', name: 'Serbe' },
  { code: 'az', name: 'Azerbaïdjanais' },
  { code: 'sl', name: 'Slovène' },
  { code: 'kn', name: 'Kannada' },
  { code: 'et', name: 'Estonien' },
  { code: 'mk', name: 'Macédonien' },
  { code: 'br', name: 'Breton' },
  { code: 'eu', name: 'Basque' },
  { code: 'is', name: 'Islandais' },
  { code: 'hy', name: 'Arménien' },
  { code: 'ne', name: 'Népalais' },
  { code: 'mn', name: 'Mongol' },
  { code: 'bs', name: 'Bosnien' },
  { code: 'kk', name: 'Kazakh' },
  { code: 'sq', name: 'Albanais' },
  { code: 'sw', name: 'Swahili' },
  { code: 'gl', name: 'Galicien' },
  { code: 'mr', name: 'Marathi' },
  { code: 'pa', name: 'Pendjabi' },
  { code: 'si', name: 'Cingalais' },
  { code: 'km', name: 'Khmer' },
  { code: 'sn', name: 'Shona' },
  { code: 'yo', name: 'Yoruba' },
  { code: 'so', name: 'Somali' },
  { code: 'af', name: 'Afrikaans' },
  { code: 'oc', name: 'Occitan' },
  { code: 'ka', name: 'Géorgien' },
  { code: 'be', name: 'Biélorusse' },
  { code: 'tg', name: 'Tadjik' },
  { code: 'sd', name: 'Sindhi' },
  { code: 'gu', name: 'Gujarati' },
  { code: 'am', name: 'Amharique' },
  { code: 'yi', name: 'Yiddish' },
  { code: 'lo', name: 'Lao' },
  { code: 'uz', name: 'Ouzbek' },
  { code: 'fo', name: 'Féroïen' },
  { code: 'ht', name: 'Créole haïtien' },
  { code: 'ps', name: 'Pachto' },
  { code: 'tk', name: 'Turkmène' },
  { code: 'nn', name: 'Norvégien nynorsk' },
  { code: 'mt', name: 'Maltais' },
  { code: 'sa', name: 'Sanskrit' },
  { code: 'lb', name: 'Luxembourgeois' },
  { code: 'my', name: 'Birman' },
  { code: 'bo', name: 'Tibétain' },
  { code: 'tl', name: 'Tagalog' },
  { code: 'mg', name: 'Malgache' },
  { code: 'as', name: 'Assamais' },
  { code: 'tt', name: 'Tatar' },
  { code: 'haw', name: 'Hawaïen' },
  { code: 'ln', name: 'Lingala' },
  { code: 'ha', name: 'Haoussa' },
  { code: 'ba', name: 'Bachkir' },
  { code: 'jw', name: 'Javanais' },
  { code: 'su', name: 'Soundanais' },
];

interface LanguageSelectionProps {
  selectedLanguage: string;
  onLanguageChange: (language: string) => void;
  disabled?: boolean;
  provider?: 'localWhisper' | 'parakeet' | 'deepgram' | 'elevenLabs' | 'groq' | 'openai';
}

export function LanguageSelection({
  selectedLanguage,
  onLanguageChange,
  disabled = false,
  provider = 'localWhisper'
}: LanguageSelectionProps) {
  const [saving, setSaving] = useState(false);
  const { setSelectedLanguage } = useConfig();

  // Parakeet only supports auto-detection (doesn't support manual language selection)
  const isParakeet = provider === 'parakeet';
  const availableLanguages = isParakeet
    ? LANGUAGES.filter(lang => lang.code === 'auto' || lang.code === 'auto-translate')
    : LANGUAGES;

  const handleLanguageChange = async (languageCode: string) => {
    setSaving(true);
    try {
      // Save language preference to localStorage and sync to backend
      setSelectedLanguage(languageCode);
      onLanguageChange(languageCode);
      console.log('Language preference saved:', languageCode);

      // Track language selection analytics
      const selectedLang = LANGUAGES.find(lang => lang.code === languageCode);
      await Analytics.track('language_selected', {
        language_code: languageCode,
        language_name: selectedLang?.name || 'Unknown',
        is_auto_detect: (languageCode === 'auto').toString(),
        is_auto_translate: (languageCode === 'auto-translate').toString()
      });

      // Show success toast
      const languageName = selectedLang?.name || languageCode;
      toast.success("Préférence de langue enregistrée", {
        description: `Langue de transcription : ${languageName}`
      });
    } catch (error) {
      console.error('Failed to save language preference:', error);
      toast.error("Impossible d’enregistrer la préférence de langue", {
        description: error instanceof Error ? error.message : String(error)
      });
    } finally {
      setSaving(false);
    }
  };

  // Find the selected language name for display
  const selectedLanguageName = LANGUAGES.find(
    lang => lang.code === selectedLanguage
  )?.name || 'Détection automatique (langue d’origine)';

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-gray-600" />
          <h4 className="text-sm font-medium text-gray-900">Langue de transcription</h4>
        </div>
      </div>

      <div className="space-y-2">
        <select
          value={selectedLanguage}
          onChange={(e) => handleLanguageChange(e.target.value)}
          disabled={disabled || saving}
          className="w-full px-3 py-2 text-sm bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500 disabled:bg-gray-50 disabled:text-gray-500"
        >
          {availableLanguages.map((language) => (
            <option key={language.code} value={language.code}>
              {language.name}
              {language.code !== 'auto' && language.code !== 'auto-translate' && ` (${language.code})`}
            </option>
          ))}
        </select>

        {/* Parakeet language limitation warning */}
        {isParakeet && (
          <div className="p-2 bg-amber-50 border border-amber-200 rounded text-amber-800">
            <p className="font-medium">ℹ️ Langues prises en charge par Parakeet</p>
            <p className="mt-1 text-xs">Parakeet ne prend actuellement en charge que la détection automatique de la langue. La sélection manuelle n’est pas disponible. Utilisez Whisper si vous devez indiquer une langue précise.</p>
          </div>
        )}

        {/* Info text */}
        <div className="text-xs space-y-2 pt-2">
          <p className="text-gray-600">
            <strong>Langue actuelle :</strong> {selectedLanguageName}
          </p>
          {selectedLanguage === 'auto' && (
            <div className="p-2 bg-yellow-50 border border-yellow-200 rounded text-yellow-800">
              <p className="font-medium">⚠️ La détection automatique peut produire des résultats incorrects</p>
              <p className="mt-1">Pour une meilleure précision, sélectionnez votre langue (par ex. français, anglais, etc.)</p>
            </div>
          )}
          {selectedLanguage === 'auto-translate' && (
            <div className="p-2 bg-blue-50 border border-blue-200 rounded text-blue-800">
              <p className="font-medium">🌐 Mode traduction activé</p>
              <p className="mt-1">Tout l’audio sera automatiquement traduit en anglais. Idéal pour les réunions multilingues nécessitant une sortie en anglais.</p>
            </div>
          )}
          {selectedLanguage !== 'auto' && selectedLanguage !== 'auto-translate' && (
            <p className="text-gray-600">
              La transcription sera optimisée pour : <strong>{selectedLanguageName}</strong>
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
