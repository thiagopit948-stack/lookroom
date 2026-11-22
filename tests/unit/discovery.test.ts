import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import {category,discoveryHref,searchTerm} from '@/modules/social/domain/discovery';
import {SocialShell} from '@/modules/social/ui/social-shell';
import Search from '@/app/(social)/busca/page';

it('preserva termos especiais ao alternar a categoria e ao avançar a página',()=>{
  const q='Vestido rosa & #Y2K 100%_';
  for(const categoria of category.options){
    const url=new URL(discoveryHref('/busca',{q,categoria,apos:'autor'}),'https://fixture.invalid');
    expect(url.searchParams.get('q')).toBe(q);
    expect(url.searchParams.get('categoria')).toBe(categoria);
    expect(url.searchParams.get('apos')).toBe('autor');
  }
  expect(searchTerm.safeParse('a'.repeat(81)).success).toBe(false);
  expect(searchTerm.safeParse('a'+String.fromCharCode(0)+'b').success).toBe(false);
});
it('oferece navegação para explorar e pesquisa GET acessível no cabeçalho',()=>{
  const html=renderToStaticMarkup(SocialShell({username:'autor',displayName:'Autor',children:null}));
  expect(html).toContain('href="/explorar"');
  expect(html).toContain('action="/busca"');
  expect(html).toContain('role="search"');
  expect(html).toContain('name="q"');
});
it('trata uma busca vazia antes das consultas',async()=>{
  const html=renderToStaticMarkup(await Search({searchParams:Promise.resolve({q:'  '})}));
  expect(html).toContain('Digite um nome');
});
