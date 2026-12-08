import type { Template, TemplateSectionFormat } from '@/types/templates';

/** Editable form state for a template section */
export interface TemplateSectionDraft {
  /** Stable React key, never sent to the backend */
  key: string;
  title: string;
  instruction: string;
  format: TemplateSectionFormat;
  itemFormat: string;
}

/** Editable form state for a template */
export interface TemplateDraft {
  name: string;
  description: string;
  sections: TemplateSectionDraft[];
}

export interface TemplateDraftErrors {
  name?: string;
  description?: string;
  sections?: string;
  /** Errors per section, keyed by `TemplateSectionDraft.key` */
  sectionErrors: Record<string, { title?: string; instruction?: string }>;
}

let sectionKeyCounter = 0;

function nextSectionKey(): string {
  sectionKeyCounter += 1;
  return `section-${sectionKeyCounter}`;
}

export function createEmptySection(): TemplateSectionDraft {
  return { key: nextSectionKey(), title: '', instruction: '', format: 'paragraph', itemFormat: '' };
}

export function createEmptyDraft(): TemplateDraft {
  return { name: '', description: '', sections: [createEmptySection()] };
}

export function templateToDraft(template: Template): TemplateDraft {
  return {
    name: template.name,
    description: template.description,
    sections: template.sections.map((section) => ({
      key: nextSectionKey(),
      title: section.title,
      instruction: section.instruction,
      format: section.format,
      // The backend uses item_format first and falls back to example_item_format
      itemFormat: section.item_format ?? section.example_item_format ?? '',
    })),
  };
}

export function draftToTemplate(draft: TemplateDraft): Template {
  return {
    name: draft.name.trim(),
    description: draft.description.trim(),
    sections: draft.sections.map((section) => {
      const itemFormat = section.itemFormat.trim();
      return {
        title: section.title.trim(),
        instruction: section.instruction.trim(),
        format: section.format,
        ...(itemFormat ? { item_format: itemFormat } : {}),
      };
    }),
  };
}

/** Mirrors Template::validate in the Rust backend */
export function validateTemplateDraft(draft: TemplateDraft): TemplateDraftErrors {
  const errors: TemplateDraftErrors = { sectionErrors: {} };

  if (!draft.name.trim()) errors.name = 'Le nom est obligatoire';
  if (!draft.description.trim()) errors.description = 'La description est obligatoire';
  if (draft.sections.length === 0) errors.sections = 'Ajoutez au moins une section';

  for (const section of draft.sections) {
    const sectionError: { title?: string; instruction?: string } = {};
    if (!section.title.trim()) sectionError.title = 'Le titre est obligatoire';
    if (!section.instruction.trim()) sectionError.instruction = 'L’instruction est obligatoire';
    if (sectionError.title || sectionError.instruction) {
      errors.sectionErrors[section.key] = sectionError;
    }
  }

  return errors;
}

export function hasTemplateDraftErrors(errors: TemplateDraftErrors): boolean {
  return Boolean(
    errors.name ||
    errors.description ||
    errors.sections ||
    Object.keys(errors.sectionErrors).length > 0
  );
}
