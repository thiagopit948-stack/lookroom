import 'server-only';
import { cache } from 'react';
import { z } from 'zod';
import { notFound, redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getAuthenticatedSessionContext } from '@/modules/auth/server/session';
import { profileMediaUrl } from '@/modules/profiles/domain/media-url';
import { cursorQuerySchema } from '../domain/schemas';
import type { Phase3Database } from './db-overlay.types';
import { fetchCursorPaginatedLooks } from './post-service';

export const socialViewer = cache(async () => {
  const session = await getAuthenticatedSessionContext();
  if (session.status === 'needs_onboarding') redirect('/onboarding');
  if (session.status === 'suspended') redirect('/conta');
  if (session.status !== 'active') redirect('/entrar');
  return { session, db: await createSupabaseServerClient<Phase3Database>() };
});

// Staff RLS grants operational visibility. Social pages still use ordinary audience rules.
export const socialAuthor = cache(async (id: string) => {
  const { db, session } = await socialViewer();
  if (id === session.userId || !session.roles.some(role => role !== 'user')) return true;
  const [profile, blocks, follow] = await Promise.all([
    db.from('profiles').select('visibility').eq('id', id).eq('is_suspended', false).maybeSingle(),
    db.from('user_blocks').select('blocker_id').or(
      `and(blocker_id.eq.${id},blocked_id.eq.${session.userId}),and(blocker_id.eq.${session.userId},blocked_id.eq.${id})`
    ).limit(1),
    db.from('follows').select('status').eq('follower_id', session.userId)
      .eq('following_id', id).eq('status', 'accepted').maybeSingle(),
  ]);
  if (profile.error || blocks.error || follow.error) throw new Error('Falha ao verificar visibilidade.');
  return !!profile.data && !blocks.data.length && (profile.data.visibility === 'public' || !!follow.data);
});

export type SocialQuery = Record<string, string | string[] | undefined>;

export async function readLooks(query: SocialQuery, authorId?: string, following = false, discovery?: {term?:string;tag?:string;lookId?:string}) {
  const { db, session } = await socialViewer();
  const cursor = cursorQuerySchema.safeParse({ cursorCreatedAt: query.data, cursorId: query.id });
  if (!cursor.success || Boolean(query.data) !== Boolean(query.id)) notFound();
  const page = await fetchCursorPaginatedLooks({ supabase: db, rawCursor: cursor.data,
    ...(discovery ? {discovery} : {}),
    ...(following ? {followingViewerId:session.userId} : {}),
    ...(authorId ? { authorId } : {}) });
  const visible = await Promise.all(page.items.map(item => socialAuthor(item.authorId)));
  const items = page.items.filter((_, i) => visible[i]);
  if (!items.length || (discovery && !discovery.lookId)) return {...page,items};
  const {data,error} = await db.rpc('social_like_states',{post_ids:items.map(post=>post.id)});
  if (error?.code === 'PGRST202') return {...page,items};
  if (error) throw new Error('Falha ao carregar curtidas.');
  const reactions = new Map(data?.map(row=>[row.post_id,row]));
  return {...page,items:items.flatMap(post=>{
    const reaction = reactions.get(post.id);
    return reaction ? [{...post,reaction}] : [];
  })};
}

const followStateSchema = z.object({
  visible:z.boolean(), username:z.string(), display_name:z.string(), status:z.enum(['none','pending','accepted']),
  followers:z.number().int().nonnegative(), following:z.number().int().nonnegative(), requests:z.array(z.string()),
});
export async function readFollowState(handle:string) {
  const {db} = await socialViewer();
  const {data,error} = await db.rpc('social_profile_state',{handle});
  if(error?.code==='PGRST202') return null;
  if(error) throw new Error('Falha ao carregar seguidores.');
  if(!data) notFound();
  return followStateSchema.parse(data);
}

export const readProfile = cache(async (username: string) => {
  const { db } = await socialViewer();
  const profile = await db.from('profiles').select('*')
    .eq('username', username).eq('is_suspended', false).maybeSingle();
  if (profile.error) throw new Error('Falha ao carregar o perfil.');
  if (!profile.data || !(await socialAuthor(profile.data.id))) notFound();
  const count = await db.from('posts').select('id', { count: 'exact', head: true })
    .eq('author_id', profile.data.id).eq('is_hidden_by_moderation', false);
  if (count.error || count.count === null) throw new Error('Falha ao contar looks.');
  return { ...profile.data, count: count.count };
});

export async function readRelations(anchor:string, direction:'followers'|'following', after:string) {
  const {db} = await socialViewer();
  const limit = 20;
  const {data,error} = await db.rpc('social_directory',{
    anchor,direction,term:'',page_size:limit+1,after_handle:after,
  });
  if (error || !data) throw new Error('Falha ao carregar a lista de perfis.');
  const page = data.slice(0,limit);
  const avatars = await readVisibleAvatars(page.map(person => person.username));
  return {people:page.map(person=>({...person,avatar:avatars.get(person.username)})),
    next:data.length>limit ? page[limit-1]!.username : null};
}

export async function readVisibleAvatars(handles: string[]) {
  const { db } = await socialViewer();
  const avatars = new Map<string,string>();
  if (handles.length) {
    const profiles = await db.from('profiles').select('id,username,avatar_path')
      .eq('is_suspended',false).in('username',handles);
    if (profiles.error) throw new Error('Falha ao carregar os avatares.');
    await Promise.all(profiles.data.map(async profile=>{
      const url = profileMediaUrl(profile.id,'avatar',profile.avatar_path);
      if (url && await socialAuthor(profile.id)) avatars.set(profile.username,url);
    }));
  }
  return avatars;
}
