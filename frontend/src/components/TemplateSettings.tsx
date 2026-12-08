'use client';

import { useState, useEffect, useCallback } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { toast } from 'sonner';
import { Copy, Loader2, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { Button } from './ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from './ui/dialog';
import { TemplateEditor } from './TemplateEditor';
import { cn } from '@/lib/utils';
import type { TemplateDefinition, TemplateInfo, TemplateSource } from '@/types/templates';
import {
  TemplateDraft,
  createEmptyDraft,
  draftToTemplate,
  templateToDraft,
} from '@/lib/template-drafts';

const SOURCE_BADGES: Record<TemplateSource, { label: string; className: string }> = {
  builtin: { label: 'Intégré', className: 'bg-gray-100 text-gray-700' },
  modified: { label: 'Modifié', className: 'bg-amber-100 text-amber-800' },
  custom: { label: 'Personnalisé', className: 'bg-blue-100 text-blue-800' },
};

type EditorState =
  | { mode: 'create'; draft: TemplateDraft }
  | { mode: 'edit'; templateId: string; source: TemplateSource; draft: TemplateDraft };

export function TemplateSettings() {
  const [templates, setTemplates] = useState<TemplateInfo[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [editor, setEditor] = useState<EditorState | null>(null);

  // Delete (custom) or restore (modified built-in) confirmation
  const [removeTarget, setRemoveTarget] = useState<TemplateInfo | null>(null);
  const [isRemoveDialogOpen, setIsRemoveDialogOpen] = useState(false);
  const [isRemoving, setIsRemoving] = useState(false);
  const isRestore = removeTarget?.source === 'modified';

  const fetchTemplates = useCallback(async () => {
    try {
      const list = await invoke<TemplateInfo[]>('api_list_templates');
      setTemplates(list);
    } catch (error) {
      console.error('Failed to load templates:', error);
      toast.error('Impossible de charger les modèles de résumé');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchTemplates();
  }, [fetchTemplates]);

  const loadTemplate = async (templateId: string): Promise<TemplateDefinition | null> => {
    try {
      return await invoke<TemplateDefinition>('api_get_template', { templateId });
    } catch (error) {
      console.error('Failed to load template:', error);
      toast.error('Impossible de charger le modèle de résumé', { description: String(error) });
      return null;
    }
  };

  const handleEdit = async (template: TemplateInfo) => {
    const definition = await loadTemplate(template.id);
    if (!definition) return;
    setEditor({
      mode: 'edit',
      templateId: definition.id,
      source: definition.source,
      draft: templateToDraft(definition),
    });
  };

  const handleDuplicate = async (template: TemplateInfo) => {
    const definition = await loadTemplate(template.id);
    if (!definition) return;
    setEditor({
      mode: 'create',
      draft: { ...templateToDraft(definition), name: `${definition.name} (copie)` },
    });
  };

  const handleSave = async (draft: TemplateDraft) => {
    if (!editor) return;
    const template = draftToTemplate(draft);

    try {
      if (editor.mode === 'create') {
        await invoke<string>('api_create_template', { template });
        toast.success('Modèle de résumé créé', {
          description: `« ${template.name} » est désormais disponible pour la génération de résumés`,
        });
      } else {
        await invoke('api_update_template', { templateId: editor.templateId, template });
        toast.success('Modèle de résumé enregistré', { description: `« ${template.name} » a été mis à jour` });
      }
      setEditor(null);
      await fetchTemplates();
    } catch (error) {
      // Keep the editor open so the user doesn't lose their changes
      console.error('Failed to save template:', error);
      toast.error('Impossible d’enregistrer le modèle de résumé', { description: String(error) });
    }
  };

  const openRemoveDialog = (template: TemplateInfo) => {
    setRemoveTarget(template);
    setIsRemoveDialogOpen(true);
  };

  const handleConfirmRemove = async () => {
    if (!removeTarget) return;

    setIsRemoving(true);
    try {
      await invoke('api_delete_template', { templateId: removeTarget.id });
      toast.success(isRestore ? 'Modèle de résumé restauré' : 'Modèle de résumé supprimé', {
        description: isRestore
          ? `« ${removeTarget.name} » a retrouvé sa version d’origine`
          : `« ${removeTarget.name} » a été supprimé`,
      });
      setIsRemoveDialogOpen(false);
      await fetchTemplates();
    } catch (error) {
      console.error('Failed to remove template:', error);
      toast.error(isRestore ? 'Impossible de restaurer le modèle de résumé' : 'Impossible de supprimer le modèle de résumé', {
        description: String(error),
      });
    } finally {
      setIsRemoving(false);
    }
  };

  if (editor) {
    const isShippedTemplate = editor.mode === 'edit' && editor.source !== 'custom';
    return (
      <TemplateEditor
        title={editor.mode === 'create' ? 'Nouveau modèle de résumé' : 'Modifier le modèle de résumé'}
        notice={
          isShippedTemplate
            ? 'Il s’agit d’un modèle intégré. Vos modifications sont enregistrées dans une copie personnelle, et vous pouvez restaurer la version d’origine à tout moment.'
            : undefined
        }
        initialDraft={editor.draft}
        onSave={handleSave}
        onCancel={() => setEditor(null)}
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <div className="flex items-start justify-between gap-6">
          <div>
            <h3 className="text-lg font-semibold text-gray-900 mb-2">Modèles de résumé</h3>
            <p className="text-sm text-gray-600">
              Les modèles de résumé définissent les sections et les instructions que l’IA suit pour rédiger le résumé d’une réunion.
              Choisissez-en un dans le menu « Modèle de résumé » au moment de générer un résumé.
            </p>
          </div>
          <Button
            variant="blue"
            className="flex-shrink-0"
            onClick={() => setEditor({ mode: 'create', draft: createEmptyDraft() })}
          >
            <Plus />
            Nouveau modèle
          </Button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-gray-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          Chargement des modèles...
        </div>
      ) : templates.length === 0 ? (
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm text-center text-sm text-gray-600">
          Aucun modèle de résumé trouvé.
        </div>
      ) : (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm divide-y divide-gray-200">
          {templates.map((template) => {
            const badge = SOURCE_BADGES[template.source] ?? SOURCE_BADGES.builtin;
            return (
              <div key={template.id} className="flex items-center justify-between gap-4 p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <h4 className="font-medium text-gray-900 truncate">{template.name}</h4>
                    <span className={cn('px-2 py-0.5 text-xs font-medium rounded-full flex-shrink-0', badge.className)}>
                      {badge.label}
                    </span>
                  </div>
                  <p className="text-sm text-gray-600 line-clamp-2">{template.description}</p>
                </div>

                <div className="flex items-center gap-1 flex-shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleEdit(template)}
                    title="Modifier"
                    aria-label={`Modifier ${template.name}`}
                  >
                    <Pencil />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleDuplicate(template)}
                    title="Dupliquer"
                    aria-label={`Dupliquer ${template.name}`}
                  >
                    <Copy />
                  </Button>
                  {template.source === 'modified' && (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => openRemoveDialog(template)}
                      title="Restaurer la version d’origine"
                      aria-label={`Restaurer la version d’origine de ${template.name}`}
                    >
                      <RotateCcw />
                    </Button>
                  )}
                  {template.source === 'custom' && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-red-600 hover:text-red-700 hover:bg-red-50"
                      onClick={() => openRemoveDialog(template)}
                      title="Supprimer"
                      aria-label={`Supprimer ${template.name}`}
                    >
                      <Trash2 />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="p-4 bg-blue-50 border border-blue-200 rounded-lg">
        <p className="text-sm text-blue-800">
          <strong>Remarque :</strong> les modèles intégrés ne peuvent pas être supprimés, mais vous pouvez les modifier et restaurer la
          version d’origine à tout moment. Les modifications ne s’appliquent qu’aux résumés générés ensuite.
        </p>
      </div>

      <Dialog
        open={isRemoveDialogOpen}
        onOpenChange={(open) => {
          if (!isRemoving) setIsRemoveDialogOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>{isRestore ? 'Restaurer le modèle d’origine ?' : 'Supprimer le modèle de résumé ?'}</DialogTitle>
            <DialogDescription>
              {isRestore
                ? `Vos modifications de « ${removeTarget?.name} » seront abandonnées et la version intégrée sera restaurée.`
                : `« ${removeTarget?.name} » sera définitivement supprimé. Les résumés existants ne sont pas affectés.`}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsRemoveDialogOpen(false)} disabled={isRemoving}>
              Annuler
            </Button>
            <Button variant={isRestore ? 'blue' : 'red'} onClick={handleConfirmRemove} disabled={isRemoving}>
              {isRemoving && <Loader2 className="animate-spin" />}
              {isRestore ? 'Restaurer' : 'Supprimer'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
