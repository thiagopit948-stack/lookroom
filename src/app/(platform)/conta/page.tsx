import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { SurfaceCard } from '@/components/ui/surface-card';
import { DEFAULT_LOCALE, getDictionary } from '@/i18n';
import { getAuthenticatedSessionContext } from '@/modules/auth/server/session';
import { DeleteAccountPanel } from '@/modules/auth/ui/delete-account-panel';

import { updateVisibility } from './update-visibility';

export default async function AccountPage({searchParams}: {searchParams: Promise<{privacidade?:string}>}) {
  const {privacidade} = await searchParams;
  const [dict, session] = await Promise.all([
    getDictionary(DEFAULT_LOCALE),
    getAuthenticatedSessionContext(),
  ]);

  if (session.status === 'unauthenticated' || session.status === 'unconfirmed_email') {
    redirect('/entrar?next=/conta');
  }

  if (session.status === 'needs_onboarding') {
    redirect('/onboarding');
  }

  const copy = dict.auth.account;
  const { profile } = session;

  return (
    <div className="pd-account space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {copy.title}
          </h1>
          <p className="text-sm text-muted">{copy.subtitle}</p>
        </div>
        {session.status === 'active' ? (
          <Link href="/looks/novo" className="pd-create">
            Criar look
          </Link>
        ) : null}
      </div>

      {session.status === 'suspended' ? (
        <Alert variant="error" title={copy.suspendedTitle}>
          {copy.suspendedBody}
        </Alert>
      ) : null}

      <SurfaceCard className="space-y-4">
        <h2 className="text-base font-bold text-foreground">{copy.profileSectionTitle}</h2>
        <dl className="grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium text-muted">{copy.usernameLabel}</dt>
            <dd className="mt-1 font-semibold text-foreground">@{profile.username}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted">{copy.displayNameLabel}</dt>
            <dd className="mt-1 font-semibold text-foreground">{profile.display_name}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted">{copy.emailLabel}</dt>
            <dd className="mt-1 font-medium text-foreground">{session.email ?? '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium text-muted">{copy.visibilityLabel}</dt>
            <dd className="mt-1">
              <Badge variant={profile.visibility === 'public' ? 'brand' : 'secondary'}>
                {profile.visibility === 'public'
                  ? copy.visibilityPublic
                  : copy.visibilityFollowersOnly}
              </Badge>
            </dd>
          </div>
        </dl>
      </SurfaceCard>

      {session.status === 'active' && <SurfaceCard className="space-y-3">
        <h2 className="font-bold">Privacidade do perfil</h2>
        {session.safety?.declared_age_tier === 'adult_18_plus' ? <form action={updateVisibility} className="space-y-3">
          <label className="block" htmlFor="visibility">Quem pode ver seus looks?</label>
          <select className="rounded-lg border p-2" name="visibility" id="visibility" defaultValue={profile.visibility}>
            <option value="public">Perfil público</option>
            <option value="followers_only">Privado · seguidores aprovados</option>
          </select>
          <p>Seu nome e username continuam pesquisáveis. Solicitações pendentes continuam aguardando sua decisão.</p>
          <button className="pd-more" type="submit">Salvar privacidade</button>
        </form> : <p>A proteção desta conta mantém os looks restritos a seguidores aprovados.</p>}
        {privacidade === 'salva' && <p role="status">Privacidade atualizada.</p>}
        {privacidade === 'erro' && <p role="alert">Não foi possível alterar a privacidade.</p>}
      </SurfaceCard>}
      <SurfaceCard className="space-y-3">
        <h2 className="text-base font-bold text-foreground">{copy.safetySectionTitle}</h2>
        <p className="text-xs text-muted">
          <span className="font-semibold text-foreground">{copy.ageVerificationLabel}:</span>{' '}
          {copy.ageUnverifiedValue}
        </p>
        <Alert variant="info">{copy.monetizationLockNotice}</Alert>
      </SurfaceCard>

      <DeleteAccountPanel copy={copy} />
    </div>
  );
}
