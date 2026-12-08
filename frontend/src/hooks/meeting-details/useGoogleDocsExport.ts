import { useCallback, useRef, useState, RefObject } from 'react';
import { useRouter } from 'next/navigation';
import { invoke } from '@tauri-apps/api/core';
import { toast } from 'sonner';
import { MeetingSummary } from '@/types';
import { BlockNoteSummaryViewRef } from '@/components/AISummary/BlockNoteSummaryView';
import { hasVisibleSummaryContent } from '@/lib/summary-content';
import { buildMeetingExportHtml, fetchAllTranscripts, resolveSummaryMarkdown } from '@/lib/meeting-export';
import { exportGoogleDoc, toGoogleDriveError } from '@/lib/google-drive';

export type GoogleDocsExportContent = 'full' | 'summary' | 'transcript';

interface UseGoogleDocsExportProps {
  meeting: any;
  meetingTitle: string;
  aiSummary: MeetingSummary | null;
  blockNoteSummaryRef: RefObject<BlockNoteSummaryViewRef>;
}

export function useGoogleDocsExport({
  meeting,
  meetingTitle,
  aiSummary,
  blockNoteSummaryRef,
}: UseGoogleDocsExportProps) {
  const router = useRouter();
  const [isExporting, setIsExporting] = useState(false);
  const isExportingRef = useRef(false);

  const handleExportToGoogleDocs = useCallback(async (content: GoogleDocsExportContent) => {
    if (isExportingRef.current) return;
    isExportingRef.current = true;
    setIsExporting(true);
    const toastId = toast.loading('Export vers Google Docs…');

    try {
      const summaryMarkdown = content !== 'transcript' && hasVisibleSummaryContent(aiSummary)
        ? await resolveSummaryMarkdown(aiSummary, blockNoteSummaryRef)
        : '';
      const transcripts = content !== 'summary' ? await fetchAllTranscripts(meeting.id) : [];

      if (!summaryMarkdown.trim() && transcripts.length === 0) {
        toast.error('Rien à exporter pour cette réunion', { id: toastId });
        return;
      }

      const title = meetingTitle || meeting.title || 'Réunion';
      const html = buildMeetingExportHtml({
        title,
        createdAt: meeting.created_at,
        summaryMarkdown,
        transcripts,
      });

      const result = await exportGoogleDoc(title, html);
      console.log('✅ Meeting exported to Google Docs:', result.fileId);
      toast.success('Réunion exportée vers Google Docs', {
        id: toastId,
        description: 'Document créé dans le dossier « Meetily » de votre Google Drive.',
        duration: 10000,
        action: {
          label: 'Ouvrir',
          onClick: () => {
            invoke('open_external_url', { url: result.url }).catch((error) => {
              console.error('Failed to open Google Doc:', error);
            });
          },
        },
      });
    } catch (error) {
      console.error('❌ Google Docs export failed:', error);
      const driveError = toGoogleDriveError(error);
      if (driveError.code === 'not_connected') {
        toast.error(driveError.message, {
          id: toastId,
          action: {
            label: 'Paramètres',
            onClick: () => router.push('/settings?tab=integrations'),
          },
        });
      } else {
        toast.error('Échec de l’export vers Google Docs', {
          id: toastId,
          description: driveError.message,
        });
      }
    } finally {
      isExportingRef.current = false;
      setIsExporting(false);
    }
  }, [meeting, meetingTitle, aiSummary, blockNoteSummaryRef, router]);

  return {
    isExporting,
    handleExportToGoogleDocs,
  };
}
