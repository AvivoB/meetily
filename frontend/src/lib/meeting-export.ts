import { createElement, type RefObject } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { invoke as invokeTauri } from '@tauri-apps/api/core';
import type { MeetingSummary, Transcript } from '@/types';
import type { BlockNoteSummaryViewRef } from '@/components/AISummary/BlockNoteSummaryView';

/** Fetches ALL transcripts of a meeting from the database (not just the paginated ones). */
export async function fetchAllTranscripts(meetingId: string): Promise<Transcript[]> {
  console.log('📊 Fetching all transcripts:', meetingId);

  // First, get total count by fetching first page
  const firstPage = await invokeTauri('api_get_meeting_transcripts', {
    meetingId,
    limit: 1,
    offset: 0,
  }) as { transcripts: Transcript[]; total_count: number; has_more: boolean };

  const totalCount = firstPage.total_count;
  console.log(`📊 Total transcripts in database: ${totalCount}`);

  if (totalCount === 0) {
    return [];
  }

  // Fetch all transcripts in one call
  const allData = await invokeTauri('api_get_meeting_transcripts', {
    meetingId,
    limit: totalCount,
    offset: 0,
  }) as { transcripts: Transcript[]; total_count: number; has_more: boolean };

  console.log(`✅ Fetched ${allData.transcripts.length} transcripts from database`);
  return allData.transcripts;
}

/** Recording-relative [MM:SS] timestamp, or wall-clock time for old transcripts without audio_start_time. */
export function formatTranscriptTime(seconds: number | undefined, fallbackTimestamp: string): string {
  if (seconds === undefined) {
    return fallbackTimestamp;
  }
  const totalSecs = Math.floor(seconds);
  const mins = Math.floor(totalSecs / 60);
  const secs = totalSecs % 60;
  return `[${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}]`;
}

/**
 * Summary as markdown: from the BlockNote editor first (includes unsaved edits),
 * then the stored markdown, then the legacy section format. Returns '' when empty.
 */
export async function resolveSummaryMarkdown(
  aiSummary: MeetingSummary | null,
  blockNoteSummaryRef: RefObject<BlockNoteSummaryViewRef>,
): Promise<string> {
  let summaryMarkdown = '';

  if (blockNoteSummaryRef.current?.getMarkdown) {
    console.log('📝 Trying to get markdown from ref...');
    summaryMarkdown = await blockNoteSummaryRef.current.getMarkdown();
    console.log('📝 Got markdown from ref, length:', summaryMarkdown.length);
  }

  if (!summaryMarkdown && aiSummary && typeof aiSummary.markdown === 'string') {
    console.log('📝 Using markdown from aiSummary');
    summaryMarkdown = aiSummary.markdown;
  }

  if (!summaryMarkdown && aiSummary) {
    console.log('📝 Converting legacy format to markdown');
    summaryMarkdown = Object.entries(aiSummary)
      .filter(([key]) => {
        // Skip non-section keys
        return key !== 'markdown' && key !== 'summary_json' && key !== '_section_order' && key !== 'MeetingName';
      })
      .map(([, section]) => {
        if (section && typeof section === 'object' && 'title' in section && 'blocks' in section) {
          const sectionTitle = `## ${section.title}\n\n`;
          const sectionContent = section.blocks
            .map((block: any) => `- ${block.content}`)
            .join('\n');
          return sectionTitle + sectionContent;
        }
        return '';
      })
      .filter(s => s.trim())
      .join('\n\n');
  }

  return summaryMarkdown;
}

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// Summary headings sit one level below the "Résumé" section heading of the exported document.
const SHIFTED_HEADINGS = { h1: 'h2', h2: 'h3', h3: 'h4', h4: 'h5', h5: 'h6' } as const;

function markdownToHtml(markdown: string): string {
  return renderToStaticMarkup(
    createElement(Markdown, {
      remarkPlugins: [remarkGfm],
      components: SHIFTED_HEADINGS,
      children: markdown,
    }),
  );
}

export interface MeetingExportContent {
  title: string;
  createdAt: string;
  summaryMarkdown?: string;
  transcripts?: Transcript[];
}

/** Standalone HTML document of a meeting, ready to be converted into a Google Doc. */
export function buildMeetingExportHtml({ title, createdAt, summaryMarkdown, transcripts }: MeetingExportContent): string {
  const parts = [`<h1>${escapeHtml(title)}</h1>`];

  const date = new Date(createdAt);
  if (!Number.isNaN(date.getTime())) {
    const formattedDate = date.toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' });
    parts.push(`<p><strong>Date :</strong> ${escapeHtml(formattedDate)}</p>`);
  }

  if (summaryMarkdown?.trim()) {
    parts.push('<h2>Résumé</h2>', markdownToHtml(summaryMarkdown));
  }

  if (transcripts?.length) {
    parts.push('<h2>Transcription</h2>');
    for (const t of transcripts) {
      const time = escapeHtml(formatTranscriptTime(t.audio_start_time, t.timestamp));
      parts.push(`<p><span style="color:#6b7280">${time}</span> ${escapeHtml(t.text)}</p>`);
    }
  }

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title></head><body>${parts.join('\n')}</body></html>`;
}
