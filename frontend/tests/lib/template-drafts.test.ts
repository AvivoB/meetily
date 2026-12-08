import { describe, expect, test } from 'bun:test';
import {
  createEmptyDraft,
  draftToTemplate,
  hasTemplateDraftErrors,
  templateToDraft,
  validateTemplateDraft,
} from '../../src/lib/template-drafts';

describe('template drafts', () => {
  test('round-trips a template and trims user input', () => {
    const draft = templateToDraft({
      name: 'Standup',
      description: 'Daily updates',
      sections: [
        { title: 'Blockers', instruction: 'List blockers', format: 'list', item_format: '| Owner | Blocker |' },
        { title: 'Notes', instruction: 'Summarize', format: 'paragraph' },
      ],
    });

    draft.name = '  Standup v2  ';
    draft.sections[1].itemFormat = '   ';

    expect(draftToTemplate(draft)).toEqual({
      name: 'Standup v2',
      description: 'Daily updates',
      sections: [
        { title: 'Blockers', instruction: 'List blockers', format: 'list', item_format: '| Owner | Blocker |' },
        { title: 'Notes', instruction: 'Summarize', format: 'paragraph' },
      ],
    });
  });

  test('falls back to example_item_format and normalizes it to item_format', () => {
    const draft = templateToDraft({
      name: 'Sync',
      description: 'Project sync',
      sections: [{ title: 'Risks', instruction: 'List risks', format: 'list', example_item_format: '- risk' }],
    });

    expect(draft.sections[0].itemFormat).toBe('- risk');
    expect(draftToTemplate(draft).sections[0]).toEqual({
      title: 'Risks',
      instruction: 'List risks',
      format: 'list',
      item_format: '- risk',
    });
  });

  test('gives each section a unique key', () => {
    const draft = templateToDraft({
      name: 'A',
      description: 'B',
      sections: [
        { title: 'One', instruction: 'x', format: 'string' },
        { title: 'Two', instruction: 'y', format: 'string' },
      ],
    });

    expect(draft.sections[0].key).not.toBe(draft.sections[1].key);
  });

  test('reports missing fields like the backend validation', () => {
    const draft = createEmptyDraft();
    const errors = validateTemplateDraft(draft);
    const sectionKey = draft.sections[0].key;

    expect(hasTemplateDraftErrors(errors)).toBe(true);
    expect(errors.name).toBeDefined();
    expect(errors.description).toBeDefined();
    expect(errors.sectionErrors[sectionKey]).toEqual({
      title: 'Le titre est obligatoire',
      instruction: 'L’instruction est obligatoire',
    });

    expect(validateTemplateDraft({ ...draft, sections: [] }).sections).toBeDefined();

    const validDraft = {
      name: 'Retro',
      description: 'Sprint retrospective',
      sections: [{ ...draft.sections[0], title: 'Wins', instruction: 'List wins' }],
    };
    expect(hasTemplateDraftErrors(validateTemplateDraft(validDraft))).toBe(false);
  });
});
