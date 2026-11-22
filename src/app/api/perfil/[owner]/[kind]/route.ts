import { createSupabaseRestrictedAdminClient } from '@/lib/supabase/admin';
import { socialViewer, socialAuthor } from '@/modules/social/server/social-reader';
import type { Phase3Database } from '@/modules/social/server/db-overlay.types';
import { isOwnedMediaPath, PROFILE_MEDIA_BUCKET } from '@/modules/social/server/media-storage';
import { MAX_PROFILE_MEDIA_BYTES } from '@/modules/social/domain/media-security';

const headers = {'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const missing = () => new Response(null,{status:404,headers});
export async function GET(req: Request,{params}:{params:Promise<{owner:string;kind:string}>}) {
  const {owner,kind} = await params;
  if (kind !== 'avatar' && kind !== 'banner') return missing();
  const {db} = await socialViewer();
  const field = kind === 'avatar' ? 'avatar_path' : 'banner_path';
  const {data,error} = await db.from('profiles').select('avatar_path,banner_path').eq('id',owner).eq('is_suspended',false).maybeSingle();
  if (error) return new Response(null,{status:503,headers});
  const path = data?.[field];
  if (!path || !isOwnedMediaPath(path,owner) || new URL(req.url).searchParams.get('v') !== path.split('/')[1] || !(await socialAuthor(owner))) return missing();
  const admin = createSupabaseRestrictedAdminClient<Phase3Database>();
  const result = await admin.storage.from(PROFILE_MEDIA_BUCKET).download(path);
  if (result.error || !result.data || !result.data.size || result.data.size > MAX_PROFILE_MEDIA_BYTES) return missing();
  const mime = path.endsWith('.jpg') ? 'image/jpeg' : path.endsWith('.png') ? 'image/png' : 'image/webp';
  return new Response(result.data,{headers:{...headers,'Content-Type':mime}});
}
