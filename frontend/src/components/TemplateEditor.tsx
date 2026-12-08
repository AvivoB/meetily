'use client';

import { ReactNode, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, Info, Loader2, Plus, Trash2 } from 'lucide-react';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Textarea } from './ui/textarea';
import { Label } from './ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { cn } from '@/lib/utils';
import type { TemplateSectionFormat } from '@/types/templates';
import {
  TemplateDraft,
  TemplateDraftErrors,
  TemplateSectionDraft,
  createEmptySection,
  hasTemplateDraftErrors,
  validateTemplateDraft,
} from '@/lib/template-drafts';

const FORMAT_OPTIONS: { value: TemplateSectionFormat; label: string }[] = [
  { value: 'paragraph', label: 'Paragraphe' },
  { value: 'list', label: 'Liste' },
  { value: 'string', label: 'Texte court' },
];

const ERROR_FIELD_CLASS = 'border-red-500 focus-visible:ring-red-500';

// Errors are only highlighted after the first save attempt
const NO_ERRORS: TemplateDraftErrors = { sectionErrors: {} };

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-xs text-red-600 mt-1">{message}</p>;
}

interface TemplateEditorProps {
  title: string;
  initialDraft: TemplateDraft;
  /** Optional banner shown above the form */
  notice?: ReactNode;
  onSave: (draft: TemplateDraft) => Promise<void>;
  onCancel: () => void;
}

export function TemplateEditor({ title, initialDraft, notice, onSave, onCancel }: TemplateEditorProps) {
  const [draft, setDraft] = useState<TemplateDraft>(initialDraft);
  const [showErrors, setShowErrors] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  const errors = validateTemplateDraft(draft);
  const visibleErrors = showErrors ? errors : NO_ERRORS;

  const updateSection = (key: string, changes: Partial<TemplateSectionDraft>) => {
    setDraft((prev) => ({
      ...prev,
      sections: prev.sections.map((section) =>
        section.key === key ? { ...section, ...changes } : section
      ),
    }));
  };

  const moveSection = (index: number, offset: -1 | 1) => {
    setDraft((prev) => {
      const target = index + offset;
      if (target < 0 || target >= prev.sections.length) return prev;
      const sections = [...prev.sections];
      [sections[index], sections[target]] = [sections[target], sections[index]];
      return { ...prev, sections };
    });
  };

  const removeSection = (key: string) => {
    setDraft((prev) => ({ ...prev, sections: prev.sections.filter((section) => section.key !== key) }));
  };

  const addSection = () => {
    setDraft((prev) => ({ ...prev, sections: [...prev.sections, createEmptySection()] }));
  };

  const handleSave = async () => {
    if (hasTemplateDraftErrors(errors)) {
      setShowErrors(true);
      return;
    }

    setIsSaving(true);
    try {
      await onSave(draft);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <button
        onClick={onCancel}
        className="flex items-center gap-2 text-sm text-gray-600 hover:text-gray-900 transition-colors self-start"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Retour aux modèles de résumé</span>
      </button>

      {/* General information */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm space-y-4">
        <h3 className="text-lg font-semibold text-gray-900">{title}</h3>

        {notice && (
          <div className="flex items-start gap-3 p-3 bg-blue-50 border border-blue-200 rounded-lg">
            <Info className="h-4 w-4 text-blue-600 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-blue-800">{notice}</div>
          </div>
        )}

        <div>
          <Label htmlFor="template-name">Nom</Label>
          <Input
            id="template-name"
            value={draft.name}
            onChange={(e) => setDraft((prev) => ({ ...prev, name: e.target.value }))}
            placeholder="Ex. : Point d’équipe hebdomadaire"
            className={cn('mt-1.5', visibleErrors.name && ERROR_FIELD_CLASS)}
            autoFocus
          />
          <FieldError message={visibleErrors.name} />
        </div>

        <div>
          <Label htmlFor="template-description">Description</Label>
          <Textarea
            id="template-description"
            value={draft.description}
            onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))}
            placeholder="Dans quels cas utiliser ce modèle ?"
            rows={2}
            className={cn('mt-1.5', visibleErrors.description && ERROR_FIELD_CLASS)}
          />
          <FieldError message={visibleErrors.description} />
        </div>
      </div>

      {/* Sections */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm space-y-4">
        <div>
          <h3 className="text-lg font-semibold text-gray-900">Sections</h3>
          <p className="text-sm text-gray-600 mt-1">
            Chaque section devient un titre dans le résumé. L’instruction indique à l’IA ce qu’elle doit y écrire.
          </p>
        </div>

        {draft.sections.map((section, index) => {
          const sectionErrors = visibleErrors.sectionErrors[section.key] ?? {};
          return (
            <div key={section.key} className="rounded-lg border border-gray-200 bg-gray-50 p-4 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-gray-500">Section {index + 1}</span>
                <div className="flex items-center gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => moveSection(index, -1)}
                    disabled={index === 0}
                    title="Monter"
                    aria-label="Monter la section"
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => moveSection(index, 1)}
                    disabled={index === draft.sections.length - 1}
                    title="Descendre"
                    aria-label="Descendre la section"
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-red-600 hover:text-red-700 hover:bg-red-50"
                    onClick={() => removeSection(section.key)}
                    disabled={draft.sections.length === 1}
                    title="Retirer la section"
                    aria-label="Retirer la section"
                  >
                    <Trash2 />
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-[1fr_200px] gap-4">
                <div>
                  <Label htmlFor={`${section.key}-title`}>Titre</Label>
                  <Input
                    id={`${section.key}-title`}
                    value={section.title}
                    onChange={(e) => updateSection(section.key, { title: e.target.value })}
                    placeholder="Ex. : Actions à mener"
                    className={cn('mt-1.5 bg-white', sectionErrors.title && ERROR_FIELD_CLASS)}
                  />
                  <FieldError message={sectionErrors.title} />
                </div>
                <div>
                  <Label htmlFor={`${section.key}-format`}>Format</Label>
                  <Select
                    value={section.format}
                    onValueChange={(value) => updateSection(section.key, { format: value as TemplateSectionFormat })}
                  >
                    <SelectTrigger id={`${section.key}-format`} className="mt-1.5 bg-white">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FORMAT_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div>
                <Label htmlFor={`${section.key}-instruction`}>Instruction</Label>
                <Textarea
                  id={`${section.key}-instruction`}
                  value={section.instruction}
                  onChange={(e) => updateSection(section.key, { instruction: e.target.value })}
                  placeholder="Ex. : Liste toutes les tâches attribuées avec leur responsable et leur échéance."
                  rows={3}
                  className={cn('mt-1.5 bg-white', sectionErrors.instruction && ERROR_FIELD_CLASS)}
                />
                <FieldError message={sectionErrors.instruction} />
              </div>

              <div>
                <Label htmlFor={`${section.key}-item-format`}>
                  Format des éléments <span className="font-normal text-gray-500">(facultatif)</span>
                </Label>
                <Textarea
                  id={`${section.key}-item-format`}
                  value={section.itemFormat}
                  onChange={(e) => updateSection(section.key, { itemFormat: e.target.value })}
                  placeholder={'Ex. : | **Responsable** | Tâche | Échéance |\n| --- | --- | --- |'}
                  rows={2}
                  className="mt-1.5 bg-white font-mono text-xs md:text-xs"
                />
                <p className="text-xs text-gray-500 mt-1">
                  Structure Markdown que chaque élément doit suivre, par exemple un en-tête de tableau.
                </p>
              </div>
            </div>
          );
        })}

        <FieldError message={visibleErrors.sections} />

        <Button variant="outline" onClick={addSection}>
          <Plus />
          Ajouter une section
        </Button>
      </div>

      <div className="flex justify-end gap-3">
        <Button variant="outline" onClick={onCancel} disabled={isSaving}>
          Annuler
        </Button>
        <Button variant="blue" onClick={handleSave} disabled={isSaving}>
          {isSaving && <Loader2 className="animate-spin" />}
          Enregistrer le modèle
        </Button>
      </div>
    </div>
  );
}
