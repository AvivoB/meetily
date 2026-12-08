// Mirrors the Rust types in src-tauri/src/summary/templates/types.rs
// and src-tauri/src/summary/template_commands.rs

export type TemplateSource = 'builtin' | 'modified' | 'custom';

export type TemplateSectionFormat = 'paragraph' | 'list' | 'string';

export interface TemplateSection {
  title: string;
  instruction: string;
  format: TemplateSectionFormat;
  item_format?: string | null;
  example_item_format?: string | null;
}

export interface Template {
  name: string;
  description: string;
  sections: TemplateSection[];
}

/** Returned by `api_list_templates` */
export interface TemplateInfo {
  id: string;
  name: string;
  description: string;
  source: TemplateSource;
}

/** Returned by `api_get_template` */
export interface TemplateDefinition extends Template {
  id: string;
  source: TemplateSource;
}
