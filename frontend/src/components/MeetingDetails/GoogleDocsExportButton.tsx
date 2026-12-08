"use client";

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ChevronDown, FileUp, Loader2 } from 'lucide-react';
import Analytics from '@/lib/analytics';
import type { GoogleDocsExportContent } from '@/hooks/meeting-details/useGoogleDocsExport';

interface GoogleDocsExportButtonProps {
  hasSummary: boolean;
  hasTranscripts: boolean;
  isExporting: boolean;
  onExport: (content: GoogleDocsExportContent) => void;
}

export function GoogleDocsExportButton({
  hasSummary,
  hasTranscripts,
  isExporting,
  onExport,
}: GoogleDocsExportButtonProps) {
  const options: Array<{ content: GoogleDocsExportContent; label: string; disabled: boolean }> = [
    { content: 'full', label: 'Résumé + transcription', disabled: !hasSummary || !hasTranscripts },
    { content: 'summary', label: 'Résumé uniquement', disabled: !hasSummary },
    { content: 'transcript', label: 'Transcription uniquement', disabled: !hasTranscripts },
  ];

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          title="Exporter vers Google Docs"
          disabled={isExporting}
        >
          {isExporting ? <Loader2 className="animate-spin" /> : <FileUp />}
          <span className="hidden @[40rem]:inline">{isExporting ? 'Export...' : 'Google Docs'}</span>
          <ChevronDown size={14} className="text-gray-400" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Exporter vers Google Docs</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {options.map((option) => (
          <DropdownMenuItem
            key={option.content}
            disabled={option.disabled}
            onSelect={() => {
              Analytics.trackButtonClick(`export_google_docs_${option.content}`, 'meeting_details');
              onExport(option.content);
            }}
          >
            {option.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
