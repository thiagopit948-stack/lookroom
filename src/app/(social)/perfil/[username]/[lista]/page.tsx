import Link from 'next/link';
import { notFound } from 'next/navigation';
import { usernameSchema } from '@/modules/auth/domain/schemas';
import { readFollowState, readRelations, type SocialQuery } from '@/modules/social/server/social-reader';
import { Monogram } from '@/modules/social/ui/social-looks';

export default async function Relations({params,searchParams}:{
  params:Promise<{username:string;lista:string}>; searchParams:Promise<SocialQuery>;
}) {
  const {username,lista} = await params;
  if (lista!=='seguidores' && lista!=='seguindo') notFound();
  const {apos} = await searchParams;
  if (apos!==undefined && !usernameSchema.safeParse(apos).success) notFound();
  const profile = await readFollowState(username);
  if (!profile) notFound();
  const path='/perfil/'+encodeURIComponent(profile.username);
  const followers=lista==='seguidores';
  const page=await readRelations(profile.username,followers?'followers':'following',typeof apos==='string'?apos:'');
  return <section className="pd-directory pd-card">
    <Link href={path}>Voltar ao perfil de @{profile.username}</Link>
    <h1>{followers?'Seguidores':'Seguindo'} · @{profile.username}</h1>
    {page.people.length ? <ul>{page.people.map(person=><li key={person.username}>
      <Link href={'/perfil/'+encodeURIComponent(person.username)}>
        <Monogram name={person.display_name} src={person.avatar}/>
        <span><strong>{person.display_name}</strong><small>@{person.username}</small></span>
      </Link>
    </li>)}</ul> : <p>Nenhum perfil visível nesta página.</p>}
    {page.next && <Link className="pd-more" href={path+'/'+lista+'?apos='+encodeURIComponent(page.next)}>Próxima página</Link>}
  </section>;
}
