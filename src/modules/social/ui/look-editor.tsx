'use client';

import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { ImagePlus, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { SurfaceCard } from '@/components/ui/surface-card';
import {
  composeLookCaption,
  exceedsLookUploadBudget,
  LOOK_UPLOAD_LIMIT_MESSAGE,
  MAX_LOOK_UPLOAD_MIB,
  validateManualLookDraft,
  type CaptionFields,
} from '@/modules/social/domain/look-editor';
import { MAX_CAPTION_LENGTH, MAX_IMAGES_PER_LOOK, MAX_TAGS_PER_LOOK } from '@/modules/social/domain/schemas';
import type { LookPostMutationResult } from '@/modules/social/server/post-service';
import { CaptionAssistant } from './caption-assistant';

interface SelectedImage {
  readonly file: File;
  readonly preview: string;
}

const textAreaClass = 'w-full rounded-xl border border-subtle bg-surface px-3.5 py-2.5 text-sm text-foreground aria-invalid:border-red-500';
const blankDraft = { caption: '', description: '', hashtags: '' };

export function LookEditor({ allowedImageTypes, maxImageBytes, captionAssistantEnabled = false }: {
  readonly allowedImageTypes: readonly string[];
  readonly maxImageBytes: number;
  readonly captionAssistantEnabled?: boolean;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(blankDraft);
  const [images, setImages] = useState<SelectedImage[]>([]);
  const [status, setStatus] = useState<'idle' | 'sending' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [assistantRevision, setAssistantRevision] = useState(0);
  const previewUrls = useRef(new Set<string>());
  const sending = useRef(false);
  const imagePicker = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const urls = previewUrls.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  function addImages(files: File[]) {
    setStatus('idle');
    if (images.length + files.length > MAX_IMAGES_PER_LOOK) {
      setErrors((current) => ({ ...current, images: `Selecione até ${MAX_IMAGES_PER_LOOK} imagens por look.` }));
      return;
    }
    if (files.some((file) => !file.size || file.size > maxImageBytes
      || (file.type !== '' && !allowedImageTypes.includes(file.type)))) {
      setErrors((current) => ({
        ...current,
        images: `Escolha imagens JPEG, PNG ou WebP, com um total de até ${MAX_LOOK_UPLOAD_MIB} MiB.`,
      }));
      return;
    }

    if (exceedsLookUploadBudget([...images.map(({ file }) => file), ...files])) {
      setErrors((current) => ({ ...current, images: LOOK_UPLOAD_LIMIT_MESSAGE }));
      return;
    }

    const selections = files.map((file) => {
      const preview = URL.createObjectURL(file);
      previewUrls.current.add(preview);
      return { file, preview };
    });
    setImages([...images, ...selections]);
    clearFieldError('images');
  }

  function removeImage(preview: string) {
    URL.revokeObjectURL(preview);
    previewUrls.current.delete(preview);
    setImages((current) => current.filter((image) => image.preview !== preview));
    clearFieldError('images');
    imagePicker.current?.focus();
  }

  function editField(key: keyof typeof draft, value: string) {
    setDraft((current) => ({ ...current, [key]: value }));
    setStatus('idle');
    clearFieldError(key === 'hashtags' ? 'tags' : 'caption');
  }

  function clearFieldError(key: string) {
    setErrors((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function applyCaptionSuggestion(fields: CaptionFields) {
    setDraft((current) => ({ ...current, ...fields }));
    setStatus('idle');
    clearFieldError('caption');
    clearFieldError('tags');
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending.current) return;
    setStatus('idle');

    const parsed = validateManualLookDraft(draft);
    const nextErrors: Record<string, string> = {};
    if (!images.length) nextErrors.images = 'Selecione pelo menos uma imagem.';
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0]);
        nextErrors[key] ??= issue.message;
      }
    }
    setErrors(nextErrors);
    if (!images.length) imagePicker.current?.focus();
    if (!parsed.success || !images.length) return;

    sending.current = true;
    setStatus('sending');
    try {
      const form = new FormData();
      form.set('metadata', JSON.stringify(parsed.data));
      for (const [index, { file }] of images.entries()) form.append('images', file, `look-${index + 1}`);
      const response = await fetch('/api/looks/publish', { method: 'POST', body: form });
      const result: LookPostMutationResult | null = await response.json().catch(() => null);
      if (!response.ok || !result?.ok) {
        setErrors(result?.fieldErrors ?? {});
        setMessage(result?.message ?? (response.status === 413
          ? 'O envio excedeu o limite deste servidor. Reduza o tamanho das imagens e tente novamente.'
          : 'Não foi possível publicar. Confira os dados e tente novamente.'));
        setStatus('error');
        return;
      }

      previewUrls.current.forEach((url) => URL.revokeObjectURL(url));
      previewUrls.current.clear();
      setImages([]);
      setDraft(blankDraft);
      setAssistantRevision((current) => current + 1);
      setMessage(result.message ?? 'Look publicado com sucesso!');
      setStatus('success');
      router.push('/feed');
      router.refresh();
    } catch {
      setMessage('Falha na conexão. O rascunho foi mantido para uma nova tentativa.');
      setStatus('error');
    } finally {
      sending.current = false;
    }
  }

  const isSending = status === 'sending';
  const textLength = composeLookCaption(draft.caption, draft.description).length;

  return (
    <form className="space-y-5" onSubmit={publish}>
      <fieldset className="min-w-0 space-y-5" disabled={isSending} aria-busy={isSending}>
        <SurfaceCard className="space-y-4 p-4 sm:p-6">
          <FormField id="look-images" label="Imagens do look"
            hint={`Selecione de 1 a ${MAX_IMAGES_PER_LOOK} imagens em JPEG, PNG ou WebP, com até ${MAX_LOOK_UPLOAD_MIB} MiB no total.`}
            error={errors.images}>
            <Input id="look-images" type="file" multiple accept={allowedImageTypes.join(',')}
              ref={imagePicker}
              hasError={Boolean(errors.images)}
              aria-describedby={errors.images ? 'look-images-hint look-images-error' : 'look-images-hint'}
              className="file:mr-3 file:rounded-lg file:border-0 file:bg-elevated file:px-3 file:py-1.5 file:font-semibold file:text-foreground"
              onChange={(event) => {
                const chosen = Array.from(event.currentTarget.files ?? []);
                event.currentTarget.value = '';
                if (chosen.length) addImages(chosen);
              }} />
          </FormField>

          {images.length > 0 ? (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Prévia das imagens selecionadas">
              {images.map(({ file, preview }, index) => (
                <li key={preview} className="min-w-0">
                  <div className="relative aspect-[4/5] overflow-hidden rounded-xl border border-subtle bg-elevated">
                    <Image src={preview} alt={`Prévia da imagem ${index + 1}`} fill unoptimized className="object-contain" />
                    <Button className="absolute right-2 top-2 size-9 !p-0" variant="outline"
                      aria-label={`Remover imagem ${index + 1}: ${file.name}`} onClick={() => removeImage(preview)}>
                      <X aria-hidden="true" className="size-4" />
                    </Button>
                  </div>
                  <p className="mt-1 truncate text-xs text-muted">{file.name}</p>
                </li>
              ))}
            </ul>
          ) : (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-subtle bg-elevated px-4 py-9 text-sm text-muted">
              <ImagePlus className="size-5 shrink-0" aria-hidden="true" />
              A prévia aparece aqui.
            </div>
          )}
          <p className="text-xs text-muted" aria-live="polite">{images.length} de {MAX_IMAGES_PER_LOOK} imagens selecionadas</p>
        </SurfaceCard>

        <SurfaceCard className="space-y-5 p-4 sm:p-6">
          <FormField id="look-caption" label="Legenda" error={errors.caption}>
            <textarea id="look-caption" rows={3} maxLength={MAX_CAPTION_LENGTH} value={draft.caption}
              aria-invalid={Boolean(errors.caption)}
              aria-describedby={errors.caption ? 'look-caption-error look-text-limit' : 'look-text-limit'}
              className={textAreaClass} onChange={(event) => editField('caption', event.target.value)} />
          </FormField>
          <FormField id="look-description" label="Descrição do look" hint="Conte o que você usou, a inspiração ou os detalhes do visual.">
            <textarea id="look-description" rows={3} maxLength={MAX_CAPTION_LENGTH} value={draft.description}
              aria-invalid={Boolean(errors.caption)}
              aria-describedby={errors.caption
                ? 'look-description-hint look-caption-error look-text-limit' : 'look-description-hint look-text-limit'}
              className={textAreaClass} onChange={(event) => editField('description', event.target.value)} />
          </FormField>
          <p id="look-text-limit" className={textLength > MAX_CAPTION_LENGTH ? 'text-xs text-red-500' : 'text-xs text-muted'}>
            Legenda e descrição ficam juntas na publicação. {textLength} de {MAX_CAPTION_LENGTH} caracteres.
          </p>

          <FormField id="look-tags" label="Hashtags"
            hint={`Separe até ${MAX_TAGS_PER_LOOK} hashtags por espaço ou vírgula. Ex.: #streetwear #rpg`}
            error={errors.tags}>
            <Input id="look-tags" value={draft.hashtags} hasError={Boolean(errors.tags)}
              autoCapitalize="none" spellCheck={false}
              aria-describedby={errors.tags ? 'look-tags-hint look-tags-error' : 'look-tags-hint'}
              onChange={(event) => editField('hashtags', event.target.value)} />
          </FormField>
          <CaptionAssistant key={assistantRevision} enabled={captionAssistantEnabled} draft={draft} onApply={applyCaptionSuggestion} />
        </SurfaceCard>
      </fieldset>

      {isSending ? <p className="text-sm text-muted" role="status">Enviando imagens e publicando o look…</p> : null}
      {status === 'success' || status === 'error' ? (
        <Alert variant={status}>{message}</Alert>
      ) : null}
      <div className="flex justify-end">
        <Button type="submit" size="lg" isLoading={isSending} className="w-full sm:w-auto">
          {isSending ? 'Publicando…' : 'Publicar look'}
        </Button>
      </div>
    </form>
  );
}
