import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Alert } from '@/components/ui/alert';
import { getGroqCaptionConfig } from '@/lib/env.server';
import { getAuthenticatedSessionContext } from '@/modules/auth/server/session';
import { ALLOWED_IMAGE_MIME_TYPES, MAX_LOOK_IMAGE_BYTES } from '@/modules/social/domain/media-security';
import { LookEditor } from '@/modules/social/ui/look-editor';

export const metadata: Metadata = { title: 'Criar look' };

export default async function NewLookPage() {
  const session = await getAuthenticatedSessionContext();
  if (session.status === 'unauthenticated' || session.status === 'unconfirmed_email') {
    redirect('/entrar?next=/looks/novo');
  }
  if (session.status === 'needs_onboarding') {
    redirect('/onboarding');
  }

  return (
    <div className="pd-compose space-y-6">
      <h1 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">Criar look</h1>
      {session.status === 'suspended' ? (
        <Alert variant="error">Contas suspensas não podem publicar looks.</Alert>
      ) : (
        <LookEditor allowedImageTypes={ALLOWED_IMAGE_MIME_TYPES} maxImageBytes={MAX_LOOK_IMAGE_BYTES}
          captionAssistantEnabled={getGroqCaptionConfig() !== null} />
      )}
    </div>
  );
}
