import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { AppError } from '@/lib/errors';
import { enforceRateLimit } from '@/lib/security/rate-limit';
import { createSupabaseRestrictedAdminClient } from '@/lib/supabase/admin';
import { updateProfileInputSchema } from '../domain/schemas';
import { uploadSanitizedProfileAsset } from './profile-service';
import type { Phase3Database } from '@/modules/social/server/db-overlay.types';
import { assertActiveMediaProfile, isOwnedMediaPath, PROFILE_MEDIA_BUCKET, removeMediaObjects } from '@/modules/social/server/media-storage';

const identitySchema = updateProfileInputSchema.pick({displayName:true,bio:true});
const kinds = ['avatar','banner'] as const;
type Viewer = SupabaseClient<Phase3Database>;

export async function saveIdentity(db: Viewer, owner: string, form: FormData) {
  const {data,error} = await db.auth.getUser();
  if (error || !data.user?.email_confirmed_at || data.user.is_anonymous) throw new AppError('UNAUTHORIZED','Entre novamente.',401);
  if (data.user.id !== owner) throw new AppError('FORBIDDEN','Você só pode editar seu perfil.',403);
  await assertActiveMediaProfile(db,owner);
  enforceRateLimit({key:'identity:'+owner,maxRequests:12,windowMs:60000});
  const parsed = identitySchema.safeParse({displayName:form.get('displayName'),bio:form.get('bio')});
  if (!parsed.success) throw new AppError('VALIDATION_ERROR',parsed.error.issues[0]!.message);
  const text = {display_name:parsed.data.displayName,bio:parsed.data.bio || null};
  const revision = form.get('revision');
  if (typeof revision !== 'string' || !Number.isFinite(Date.parse(revision))) throw new AppError('VALIDATION_ERROR','Versão do perfil inválida.');
  const changes = kinds.filter(kind=>form.has(kind));
  if (!changes.length) {
    const result = await db.from('profiles').update(text).eq('id',owner).eq('updated_at',revision).eq('is_suspended',false).select('id').maybeSingle();
    if (result.error) throw new AppError('INTERNAL_ERROR','Falha ao salvar o perfil.',500);
    if (!result.data) throw new AppError('CONFLICT','O perfil mudou. Reabra o editor para revisar.',409);
    return 'Perfil atualizado.';
  }
  const current = await db.from('profiles').select('avatar_path,banner_path,updated_at').eq('id',owner).single();
  if (current.error) throw new AppError('FEATURE_DISABLED','A edição de imagens está indisponível neste ambiente.',503);
  if (current.data.updated_at !== revision) throw new AppError('CONFLICT','O perfil mudou. Reabra o editor para revisar.',409);
  const admin = createSupabaseRestrictedAdminClient<Phase3Database>();
  const patch: Partial<Record<'avatar_path'|'banner_path',string|null>> = {};
  const fresh: string[] = [];
  const old: string[] = [];
  let bindingStarted = false;
  try {
    for (const kind of changes) {
      const field = `${kind}_path` as const;
      const input = form.get(kind);
      if (input === 'remove') patch[field] = null;
      else if (input instanceof File && input.size > 0 && input.size <= 3*1024*1024) {
        const rawPosition = form.get(kind+'Position') ?? '50';
        if (typeof rawPosition !== 'string' || !/^(100|[1-9]?\d)$/.test(rawPosition)) {
          throw new AppError('VALIDATION_ERROR','Posição de recorte inválida.');
        }
        const asset = await uploadSanitizedProfileAsset({supabase:db,userId:owner,rawBytes:new Uint8Array(await input.arrayBuffer()),
          framing:{kind,position:Number(rawPosition)}});
        fresh.push(asset.storagePath);
        patch[field] = asset.storagePath;
      } else throw new AppError('VALIDATION_ERROR','Escolha uma imagem de até 3 MiB.');
      const previous = current.data[field];
      if (previous && isOwnedMediaPath(previous,owner)) old.push(previous);
    }
    bindingStarted = true;
    const result = await admin.from('profiles').update({...text,...patch}).eq('id',owner)
      .eq('updated_at',revision).eq('is_suspended',false).select('id').maybeSingle();
    if (result.error) throw new AppError('INTERNAL_ERROR','Resultado não confirmado. Confira o perfil antes de tentar novamente.',503);
    if (!result.data) {
      bindingStarted = false;
      throw new AppError('CONFLICT','O perfil mudou. Reabra o editor para revisar.',409);
    }
  } catch (error) {
    if (!bindingStarted) await removeMediaObjects(admin,PROFILE_MEDIA_BUCKET,fresh);
    throw error;
  }
  const retained = kinds.map(kind => {
    const key = `${kind}_path` as const;
    return key in patch ? patch[key] : current.data[key];
  });
  const cleaned = await removeMediaObjects(admin,PROFILE_MEDIA_BUCKET,old.filter(path=>!retained.includes(path)));
  return cleaned ? 'Perfil atualizado.' : 'Perfil atualizado. A limpeza da imagem anterior ficou pendente.';
}
