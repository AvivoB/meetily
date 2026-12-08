import { describe, expect, test } from 'bun:test';
import { buildMeetingExportHtml, formatTranscriptTime } from '../../src/lib/meeting-export';

describe('meeting export html', () => {
  test('escapes titles and transcript text', () => {
    const html = buildMeetingExportHtml({
      title: 'Point <hebdo> & suivi',
      createdAt: '2026-12-08T09:30:00Z',
      transcripts: [
        { id: '1', text: 'Bonjour <b>tout</b> & bienvenue', timestamp: '09:30:00', audio_start_time: 65.4 },
      ],
    });

    expect(html).toContain('<h1>Point &lt;hebdo&gt; &amp; suivi</h1>');
    expect(html).toContain('<h2>Transcription</h2>');
    expect(html).toContain('[01:05]</span> Bonjour &lt;b&gt;tout&lt;/b&gt; &amp; bienvenue</p>');
    expect(html).not.toContain('<h2>Résumé</h2>');
  });

  test('renders summary markdown one heading level below the section heading', () => {
    const html = buildMeetingExportHtml({
      title: 'Réunion',
      createdAt: 'not a date',
      summaryMarkdown: '# Décisions\n\n- **Lancer** la v2\n\n| Qui | Quoi |\n|---|---|\n| Aviel | Spec |\n\n<script>alert(1)</script>',
    });

    expect(html).toContain('<h2>Résumé</h2>');
    expect(html).toContain('<h2>Décisions</h2>');
    expect(html).toContain('<li><strong>Lancer</strong> la v2</li>');
    expect(html).toContain('<td>Aviel</td>');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('Date :');
  });

  test('falls back to wall-clock time for legacy transcripts', () => {
    expect(formatTranscriptTime(undefined, '09:31:12')).toBe('09:31:12');
    expect(formatTranscriptTime(3725.9, '09:31:12')).toBe('[62:05]');
  });
});
