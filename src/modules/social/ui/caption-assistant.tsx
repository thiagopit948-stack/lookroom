'use client';

import { Sparkles } from 'lucide-react';
import { useRef, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { captionContextSchema, captionSuggestionSchema } from '@/modules/social/domain/caption-assistant';
import { validateManualLookDraft, wouldReplaceCaptionFields, type CaptionFields, type ManualLookDraft } from '@/modules/social/domain/look-editor';
import { MAX_CAPTION_LENGTH } from '@/modules/social/domain/schemas';

export function CaptionAssistant({ enabled, draft, onApply }: {
  readonly enabled: boolean;
  readonly draft: ManualLookDraft;
  readonly onApply: (fields: CaptionFields) => void;
}) {
  const [suggestion, setSuggestion] = useState<CaptionFields | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState('');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const generating = useRef(false);

  async function generate() {
    if (!enabled || generating.current) return;
    const parsed = captionContextSchema.safeParse({ description: draft.description });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Confira a descrição do look.');
      return;
    }

    generating.current = true;
    setIsGenerating(true);
    setError('');
    setConfirmReplace(false);
    try {
      const response = await fetch('/api/looks/caption-suggestion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setError(body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
          ? body.message : 'Não foi possível gerar uma sugestão. Tente novamente.');
        return;
      }
      const result = captionSuggestionSchema.safeParse(body);
      if (!result.success) {
        setError('A sugestão recebida é inválida. Tente gerar outra.');
        return;
      }
      setSuggestion({
        caption: result.data.caption,
        hashtags: result.data.hashtags.map((tag) => `#${tag}`).join(' '),
      });
    } catch {
      setError('Falha na conexão. Você pode continuar editando manualmente.');
    } finally {
      generating.current = false;
      setIsGenerating(false);
    }
  }

  function discard() {
    setSuggestion(null);
    setConfirmReplace(false);
    setError('');
  }

  function apply() {
    if (!suggestion) return;
    const parsed = validateManualLookDraft({ ...suggestion, description: draft.description });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Confira os campos da sugestão.');
      return;
    }
    const fields = {
      caption: suggestion.caption.trim(),
      hashtags: parsed.data.tags.map((tag) => `#${tag}`).join(' '),
    };
    if (wouldReplaceCaptionFields(draft, fields) && !confirmReplace) {
      setError('');
      setConfirmReplace(true);
      return;
    }
    onApply(fields);
    discard();
  }

  function edit(field: keyof CaptionFields, value: string) {
    setSuggestion((current) => current ? { ...current, [field]: value } : current);
    setConfirmReplace(false);
    setError('');
  }

  return (
    <section aria-labelledby="caption-assistant-title" className="space-y-3 rounded-xl border border-subtle bg-elevated/40 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 id="caption-assistant-title" className="text-sm font-semibold text-foreground">Assistente de legendas</h2>
          <p id="caption-assistant-hint" className="text-xs leading-relaxed text-muted">
            {enabled
              ? 'Ao gerar, a descrição é enviada ao GroqCloud. A IA pode cometer erros. Revise a sugestão antes de usar.'
              : 'O assistente está indisponível neste ambiente.'}
          </p>
        </div>
        <Button variant="outline" aria-describedby="caption-assistant-hint"
          disabled={!enabled} isLoading={isGenerating} onClick={generate}>
          {!isGenerating ? <Sparkles className="size-4" aria-hidden="true" /> : null}
          {isGenerating ? 'Gerando…' : 'Gerar com IA'}
        </Button>
      </div>

      {isGenerating ? <p role="status" className="text-xs text-muted">Gerando legenda e hashtags…</p> : null}
      {error ? <Alert variant="error">{error}</Alert> : null}
      {suggestion ? (
        <div className="space-y-3">
          <p role="status" className="text-xs text-muted">Sugestão pronta para revisão.</p>
          <FormField id="suggested-caption" label="Legenda sugerida">
            <textarea id="suggested-caption" rows={3} maxLength={MAX_CAPTION_LENGTH}
              className="w-full rounded-xl border border-subtle bg-surface px-3.5 py-2.5 text-sm text-foreground"
              value={suggestion.caption} onChange={(event) => edit('caption', event.target.value)} disabled={isGenerating} />
          </FormField>
          <FormField id="suggested-hashtags" label="Hashtags sugeridas">
            <Input id="suggested-hashtags" spellCheck={false} autoCapitalize="none"
              value={suggestion.hashtags} onChange={(event) => edit('hashtags', event.target.value)} disabled={isGenerating} />
          </FormField>
          {confirmReplace ? (
            <Alert variant="warning">Aplicar a sugestão pode substituir a legenda ou as hashtags que você já escreveu.</Alert>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={apply} disabled={isGenerating}>
              {confirmReplace ? 'Confirmar substituição' : 'Aplicar sugestão'}
            </Button>
            <Button variant="ghost" onClick={discard} disabled={isGenerating}>Descartar sugestão</Button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
