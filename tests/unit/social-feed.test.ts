import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { SocialLooks } from '@/modules/social/ui/social-looks';
import { fetchCursorPaginatedLooks } from '@/modules/social/server/post-service';
import type { Phase3Database } from '@/modules/social/server/db-overlay.types';
import { isProtectedRoutePath } from '@/lib/supabase/proxy';

describe('leitura do feed e da galeria', () => {
  it('protege os dois destinos sociais', () => {
    expect(isProtectedRoutePath('/feed')).toBe(true);
    expect(isProtectedRoutePath('/perfil/autor')).toBe(true);
  });

  it('renderiza o estado vazio do perfil', () => {
    expect(renderToStaticMarkup(createElement(SocialLooks, {
      gallery: true, path: '/perfil/autor', page: {items: [], nextCursor: null}
    }))).toContain('Nenhum look visível');
  });

  it('envia o filtro de seguimento na consulta paginada e renderiza o estado vazio', async () => {
    const viewer = 'aaaaaaaa-1111-4111-8111-111111111111';
    const requests: URL[] = [];
    const db = createClient<Phase3Database>('https://fixture.invalid','unit-test', {global:{
      fetch:async url=>{ requests.push(new URL(String(url))); return Response.json([]); }
    }});
    const page = await fetchCursorPaginatedLooks({supabase:db,followingViewerId:viewer,rawCursor:{limit:3}});
    expect(requests).toHaveLength(1);
    const filter = requests[0]!.searchParams;
    expect(filter.get('select')).toContain('profiles!posts_author_id_fkey!inner(id,relationship:follows!follows_following_id_fkey!inner(status))');
    expect(filter.get('author.relationship.follower_id')).toBe('eq.'+viewer);
    expect(filter.get('author.relationship.status')).toBe('eq.accepted');
    expect(filter.get('order')).toBe('created_at.desc,id.desc');
    expect(filter.get('limit')).toBe('4');
    expect(renderToStaticMarkup(createElement(SocialLooks,{page,path:'/feed',tab:'seguindo'}))).toContain('Nenhum look das contas que você segue');
    const next = {...page,nextCursor:{createdAt:'2026-11-20T12:00:00Z',id:viewer}};
    expect(renderToStaticMarkup(createElement(SocialLooks,{page:next,path:'/feed',tab:'seguindo'}))).toContain('/feed?tab=seguindo&amp;data=');
  });

  it('monta a consulta PostgREST paginada e renderiza apenas URLs protegidas', async () => {
    const created = '2026-11-20T12:00:00+00:00';
    const id = 'aaaaaaaa-1111-4111-8111-111111111111';
    const requests: URL[] = [];
    const rows: Record<string, unknown[]> = {
      posts: [id, 'anterior'].map(key => ({id:key, created_at:created, author_id:id, caption:'Meu look'})),
      profiles:[{id,username:'autor',display_name:'Autor'}],
      post_images:[{id,post_id:id,sort_order:0,alt_text:'Vestido lilás'}],
      post_tags:[],
    };
    const db = createClient<Phase3Database>('https://fixture.invalid','unit-test', {global:{
      fetch: async url => {
        const request = new URL(String(url));
        requests.push(request);
        return Response.json(rows[request.pathname.split('/').pop()!]);
      },
    }});
    const page = await fetchCursorPaginatedLooks({supabase: db, authorId:id,
      rawCursor:{limit:1,cursorId:id,cursorCreatedAt:created}});
    const filters = requests[0]!.searchParams;
    expect(filters.get('order')).toBe('created_at.desc,id.desc');
    expect(filters.get('limit')).toBe('2');
    expect(filters.get('or')).toContain(`created_at.eq.${created},id.lt.${id}`);
    expect(filters.get('author_id')).toBe('eq.'+id);
    expect(filters.get('is_hidden_by_moderation')).toBe('eq.false');
    expect(page.nextCursor).toEqual({createdAt:created,id});
    const html = renderToStaticMarkup(createElement(SocialLooks, {page,path:'/perfil/autor',gallery:true}));
    expect(html).toContain('/api/looks/media/'+id);
    expect(html).toContain('/perfil/autor');
    expect(html).toContain('Vestido lilás');
    expect(html).toContain('Looks anteriores');
  });
});
